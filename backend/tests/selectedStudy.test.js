import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import request from "supertest";
import {createApp} from "../app.js";
import {signToken} from "../services/tokenService.js";
import User from "../models/User.js";
import {connectTestDatabase,disconnectTestDatabase} from "./helpers/testDatabase.js";
import {FocusPlan,RateAttempt,RATE,publicQuestions,grade,tutorPrompt} from "../services/focusedStudy.js";
import {examGroup,buildFocus,focusCatalog} from "../../shared/focusedPlan.js";
import {LearningPath,pathKey} from "../services/learningPath.js";
import katex from "katex";

const physics="physics-index-u1-l2";
const date="2027-02-02";
const daily={type:"daily",periodStart:date,goal:"regular",availability:[{date,start:"15:00",end:"18:00"}],lessonIds:[RATE,physics]};
const weekly={...daily,type:"weekly",studyDays:[date],budgets:{[date]:buildFocus(daily,"scientific").minutes+8}};

test("real editions, timing gates, budget, breaks, review and exam",()=>{
  const [math,phys]=focusCatalog("scientific");
  assert.equal(math.lessons.length,25);
  assert.equal(phys.lessons.length,11);
  assert.equal(phys.lessons[1].label,"تطبيقات على حفظ الزخم الخطي");
  assert.equal(buildFocus(daily,"scientific").reason,"");
  const plan=buildFocus(weekly,"scientific",{[RATE]:"completed"});
  assert.equal(plan.reviews,1);
  assert.ok(plan.sessions.every(s=>!s.start));
  assert.ok(buildFocus({...weekly,budgets:{[date]:15}},"scientific").reason);
  assert.throws(()=>buildFocus({...weekly,goal:"exam",examDate:date,studyDays:["2027-02-03"]},"scientific"));
  assert.throws(()=>buildFocus({...daily,availability:[...daily.availability,...daily.availability]},"scientific"));
  assert.throws(()=>buildFocus({...daily,availability:[{date,start:"18:00",end:"17:00"}]},"scientific"));
  assert.throws(()=>buildFocus(daily,"literary"));
});

test("ministerial priority, time and disjoint groups across breaks",()=>{
  assert.deepEqual(examGroup([1,2,3],{1:{last:{correct:true}},3:{last:{correct:false}}}),[3,2,1]);
  const groups={[RATE]:[1,2,3,4,5,6,7,8]};
  const full=buildFocus({...daily,examCount:8},"scientific",{},null,groups);
  const plain=buildFocus(daily,"scientific");
  assert.equal(full.minutes-plain.minutes,32);
  assert.ok(full.breaks.length>=plain.breaks.length);
  const parts=full.sessions.flatMap(s=>s.activities.filter(a=>a.id==="exam"));
  assert.deepEqual(parts.flatMap(a=>a.numbers),groups[RATE]);
  assert.ok(parts.every(a=>a.minutes===4*a.numbers.length));
  assert.ok(full.sessions.filter(s=>s.lessonId===physics).every(s=>!s.activities.some(a=>a.id==="exam")));
  assert.ok(buildFocus({...weekly,examCount:8},"scientific",{},null,groups).reason);
});

test("match numbered key columns and check worked arithmetic independently",()=>{
  assert.equal(publicQuestions.length,33);
  const letters="أبجد";
  const correct=[(25-40+18)-(16-32+18),Math.log(Math.E)/3,11-7,2,2-Math.E+Math.E-3,18/9,9*15/3,3*Math.PI/4,3+15,9-2,9*15/3,4*5*8/4,-10*2,3-1,2+15,3-15,2-15,(2-.5)/.5,18/3,(9-1)/4,8-8];
  const expected=[1,1/3,4,2,-1,2,45,3*Math.PI/4,18,7,45,40,-20,2,17,-12,-13,3,6,2,0];
  const key="بأجأأأجدأجدبدأأدببجأج";
  for(const [i,q] of publicQuestions.entries()){
    assert.equal(q.number,i+1);
    assert.equal(q.page,[5,11,17,24,31,33].findIndex(last=>q.number<=last)+3);
    assert.equal(q.options.length,i<21?4:0);
    assert.ok(!("key" in q || "solution" in q));
    for(const value of [q.prompt,...q.options.map(o=>"$"+o+"$")])
      for(const [,expr] of value.matchAll(/\$([^$]+)\$/g))katex.renderToString(expr,{throwOnError:true,strict:false});
    if(i<21){
      assert.equal(correct[i],expected[i]);
      assert.deepEqual([...letters].filter(a=>grade(q.number,a).correct),[key[i]]);
    }else assert.equal(grade(q.number,"خطوة").correct,null);
  }
  for(const n of [2,3,4]){
    assert.equal((n**3-1)/(n-1),n*n+n+1);
    assert.ok(Math.abs((((1+n**3+2*n*n+2)/(1+n))-3)/n-(n*n+2*n-3)/(1+n))<1e-8);
  }
  assert.deepEqual([120/12-7,(1/6-1/2).toFixed(4),2*2-4*5,(1/16-1/2)/3,(2*4**2-5)/3,(4+8*3)/4,3*5-2,(Math.sqrt(9)-1)/2,((2/5-2/7)/2).toFixed(6),(1-10)/-3],
    [3,(-1/3).toFixed(4),-16,-14/96,9,7,13,1,(2/35).toFixed(6),3]);
});

test("authenticated plan, protected solutions, progress, retry and review isolation",{skip:!process.env.MONGO_URI_TEST},async t=>{
  process.env.JWT_SECRET ||=randomBytes(48).toString("hex");
  await connectTestDatabase();t.after(disconnectTestDatabase);
  await Promise.all([RateAttempt.init(),FocusPlan.init()]);
  const api=request(createApp());
  async function student(){
    const user=await User.create({email:randomUUID()+"@example.invalid",passwordHash:"unused",fullName:"طالب تجربة",stream:"scientific",verifiedAt:new Date()});
    const token=await signToken(user._id);
    const send=(path,body)=>api[body?"post":"get"]("/api/"+path).auth(token,{type:"bearer"}).send(body);
    return {user,send};
  }
  const a=await student(),b=await student(),url="selected-study";
  await api.get("/api/"+url+"/rate").expect(401);
  const z=await student(),lessonId="math-u1-l2";
  const bank=url+"/rate?lessonId="+lessonId;
  const first=await z.send(bank).expect(200);
  assert.doesNotMatch(first.text,/sourceKey|solution|"key"|keyPage|answerImage/i);
  assert.equal(first.body.questions[0].page,14);
  const data={number:2001,lessonId,eventId:randomUUID(),answer:"أ"};
  await z.send(url+"/rate",{...data,lessonId:RATE}).expect(400);
  for(let i=0;i<2;i++){
    const {body}=await z.send(url+"/rate",data).expect(200);
    assert.equal(body.result.correct,true);
    assert.equal(body.result.keyPage,207);
  }
  assert.equal(await RateAttempt.countDocuments({owner:z.user._id}),1);
  assert.equal((await b.send(bank)).body.answered,0);
  const essay=await z.send(url+"/rate",{...data,number:2039,eventId:randomUUID(),answer:"3"}).expect(200);
  assert.equal(essay.body.result.correct,null);
  assert.match(essay.body.result.answerImage,/^iVBOR/);
  const before=await a.send(url+"/rate").expect(200);
  assert.equal(before.body.answered,0);
  assert.doesNotMatch(before.text,/sourceKey|solution|"key"/i);
  const input={number:1,eventId:randomUUID(),answer:"أ"};
  await a.send(url+"/rate",{...input,answer:""}).expect(400);
  const ctx={eventId:input.eventId,lessonId:RATE,activity:"exam",number:1};
  assert.match(await tutorPrompt(a.user,ctx,"أريد تلميحا"),/تلميح/);
  const results=await Promise.all([1,2].map(()=>a.send(url+"/rate",input).expect(200)));
  assert.equal(results[0].body.result.correct,false);
  assert.match(await tutorPrompt(a.user,ctx,"اشرح"),/نعوّض/);
  assert.match(await tutorPrompt(b.user,ctx,"اشرح"),/تلميح/);
  await a.send(url+"/rate",{...input,eventId:randomUUID(),answer:"ب"}).expect(200);
  await a.send(url+"/rate",{number:23,eventId:randomUUID(),answer:"3"}).expect(200);
  await a.send(url+"/rate",{number:0,eventId:randomUUID(),finished:true}).expect(200);
  const {rate}= (await a.send(url).expect(200)).body;
  assert.equal(rate.history[1].first.correct,false);
  assert.equal(rate.history[1].best,true);
  assert.equal(rate.attempts,3);assert.equal(rate.ungraded,1);assert.ok(rate.summary);
  assert.equal((await b.send(url).expect(200)).body.rate.attempts,0);
  const cursor={key:"study:last",value:{path:"/lectures?lesson="+RATE+"&activity=summary"},stamp:Date.now()};
  await a.send(url+"/cursor",cursor).expect(200);
  assert.deepEqual((await a.send(url+"/cursor")).body[cursor.key],cursor.value);
  assert.equal((await b.send(url+"/cursor")).body[cursor.key],undefined);
  const base=(await z.send(url+"/plans",{eventId:randomUUID(),form:{...daily,lessonIds:[RATE],examCount:5}}).expect(200)).body.plan;
  const pinned=base.sessions.flatMap(s=>s.activities.filter(a=>a.id==="exam").flatMap(a=>a.numbers));
  for(const n of pinned)await z.send(url+"/rate",{planId:base._id,lessonId:RATE,number:n,eventId:randomUUID(),answer:grade(n,"أ").correct?"ب":"أ"}).expect(200);
  const ongoing=(await z.send(url)).body.plans.find(p=>p._id===base._id);
  assert.equal(ongoing.finished,false);
  assert.equal(ongoing.suggestion,undefined);
  assert.equal(ongoing.performance[RATE],undefined);
  await z.send(url+"/plans",{eventId:randomUUID(),form:{...daily,lessonIds:[RATE],origin:base._id}}).expect(400);
  // Separate exam-only fixture to exercise the completed-plan branch.
  async function examOnly(plan){
    const sessions=plan.sessions.map(s=>({...s,activities:s.activities.filter(a=>a.id==="exam")})).filter(s=>s.activities.length);
    await FocusPlan.updateOne({_id:plan._id},{$set:{sessions}});
    plan.sessions=sessions;
  }
  await examOnly(base);
  const scored=(await z.send(url)).body.plans.find(p=>p._id===base._id);
  assert.equal(scored.performance[RATE].level,0);
  const nextDate="2027-02-03";
  const follow={eventId:randomUUID(),form:{...daily,origin:base._id,lessonIds:[RATE],periodStart:nextDate,availability:[{date:nextDate,start:"15:00",end:"18:00"}]}};
  await b.send(url+"/plans",follow).expect(400);
  const child=(await z.send(url+"/plans",follow).expect(200)).body.plan;
  assert.equal(child.origin,base._id);
  assert.equal((await z.send(url+"/plans",follow)).body.plan._id,child._id);
  assert.deepEqual((await z.send(url)).body.plans.find(p=>p._id===base._id).sessions,base.sessions);
  const strong=await student();
  const initial=(await strong.send(url+"/plans",{eventId:randomUUID(),form:{...daily,lessonIds:[RATE],examCount:5}}).expect(200)).body.plan;
  const initialIds=initial.sessions.flatMap(s=>s.activities.flatMap(a=>a.numbers||[]));
  for(const number of initialIds){
    const answer=[..."أبجد"].find(c=>grade(number,c).correct);
    await strong.send(url+"/rate",{number,answer,lessonId:RATE,eventId:randomUUID(),planId:initial._id}).expect(200);
  }
  assert.equal((await strong.send(url)).body.plans[0].suggestion,undefined);
  await examOnly(initial);
  const high=(await strong.send(url)).body.plans[0];
  assert.equal(high.performance[RATE].accuracy,100);
  assert.deepEqual(high.suggestion.enrich,[RATE]);
  const enriched=(await strong.send(url+"/plans",{...follow,form:{...follow.form,origin:initial._id}}).expect(200)).body.plan;
  const fresh=enriched.sessions.flatMap(s=>s.activities.flatMap(a=>a.numbers||[]));
  assert.ok(fresh.length&&fresh.every(n=>!initialIds.includes(n)));
  const late=await FocusPlan.create({owner:strong.user._id,stream:"scientific",eventId:randomUUID(),form:daily,
    sessions:[{...initial.sessions[0],date:"2020-01-01"}],breaks:[]});
  const move=url+"/plans/"+late._id+"/move";
  const change={session:0,date:"2035-02-01",start:"10:00"};
  await b.send(move,change).expect(400);
  await strong.send(move,{...change,date:nextDate,start:"15:00"}).expect(400);
  await strong.send(move,change).expect(200);
  await strong.send(move,change).expect(400);
  const moved=await FocusPlan.findById(late._id).lean();
  assert.equal(moved.sessions[0].originalDate,"2020-01-01");
  assert.equal(moved.sessions[0].start,"10:00");
  const payload={eventId:randomUUID(),form:weekly};
  await a.send(url+"/plans",{...payload,form:{...weekly,budgets:{[date]:10}}}).expect(400);
  const saved=(await a.send(url+"/plans",payload).expect(200)).body.plan;
  assert.equal((await a.send(url+"/plans",payload)).body.plan._id,saved._id);
  const exams=saved.sessions.flatMap(s=>s.activities.filter(a=>a.id==="exam"));
  assert.equal(exams.length,1);
  assert.equal(exams[0].minutes,8);
  assert.equal(new Set(exams[0].numbers).size,2);
  const answer={number:exams[0].numbers[0],planId:saved._id,eventId:randomUUID(),answer:"أ"};
  await b.send(url+"/rate",answer).expect(400);
  await a.send(url+"/rate",answer).expect(200);
  await a.send(url+"/rate",answer).expect(200);
  assert.deepEqual((await a.send(url)).body.plans[0].attempted,[answer.number]);
  const original=buildFocus(weekly,"scientific");
  const old=await FocusPlan.create({...original,eventId:randomUUID(),owner:a.user._id,stream:"scientific"});
  const add=url+"/plans/"+old._id+"/exams";
  await b.send(add,{count:2}).expect(400);
  const preview=(await a.send(add,{count:2}).expect(200)).body;
  assert.equal(preview.extra,8);
  await a.send(add,{count:2,confirm:preview}).expect(200);
  await a.send(add,{count:2,confirm:preview}).expect(400);
  assert.equal((await FocusPlan.findById(old._id)).minutes,original.minutes+8);
  const linked={eventId:randomUUID(),form:{...daily,parentWeeklyId:saved._id}};
  await b.send(url+"/plans",linked).expect(400);
  await a.send(url+"/plans",linked).expect(200);
  await a.send("path/"+physics,{kind:"reading"}).expect(200);
  assert.equal((await a.send(url)).body.states[physics],"completed");
  const revisited=(await a.send(url+"/plans",{eventId:randomUUID(),form:weekly})).body.plan;
  assert.ok(revisited.sessions.find(s=>s.lessonId===physics).review);
  assert.equal((await a.send(url)).body.states[physics],"completed");
  assert.equal((await LearningPath.findOne(pathKey(a.user))).nodes[physics].reported,true);
  assert.equal((await b.send(url)).body.plans.length,0);
  await b.send(url+"/plans/"+saved._id+"/remove",{}).expect(200);
  assert.ok((await a.send(url)).body.plans.some(p=>p._id===saved._id));
});

test("distinct evidence, improvement, enrichment and mixed follow up",async()=>{
  const {assess,followUp}=await import("../services/studyEvidence.js");
  const {banks}=await import("../services/focusedStudy.js");
  const all=[...banks.values()].flat();
  assert.equal(all.length,1369);
  assert.equal(new Set(all.map(q=>q.number)).size,all.length);
  const rows=Array.from({length:5},(_,i)=>({number:i+1,correct:i<2}));
  assert.equal(assess([...rows.slice(0,4),rows[0],{number:6,correct:null}]).level,null);
  const weak=assess(rows),strong=assess(rows.concat(rows.map(x=>({...x,correct:true}))));
  assert.equal(weak.level,0);assert.equal(strong.level,3);assert.equal(strong.first,40);
  const second="math-u1-l2";
  const parent={sessions:[{lessonId:second},{lessonId:RATE}]};
  const suggestion=followUp(parent,{[RATE]:weak,[second]:strong},banks,{});
  assert.deepEqual(suggestion.lessonIds,[RATE,second]);
  assert.deepEqual(suggestion.enrich,[second]);
  const plan=buildFocus({...daily,origin:"test",lessonIds:[RATE],enrich:[]},"scientific",{},null,{[RATE]:[1,2]});
  assert.ok(plan.sessions[0].activities.some(a=>a.id==="exam"));
  assert.ok(plan.sessions[0].activities.some(a=>a.id==="quiz"));
});
