import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import request from "supertest";
import {createApp} from "../app.js";
import {signToken} from "../services/tokenService.js";
import User from "../models/User.js";
import {connectTestDatabase,disconnectTestDatabase} from "./helpers/testDatabase.js";
import {FocusPlan,RateAttempt,RATE,publicQuestions,grade,tutorPrompt} from "../services/focusedStudy.js";
import {buildFocus,focusCatalog} from "../../shared/focusedPlan.js";
import {LearningPath,pathKey} from "../services/learningPath.js";
import katex from "katex";

const physics="physics-index-u1-l2";
const date="2027-02-02";
const daily={type:"daily",periodStart:date,goal:"regular",availability:[{date,start:"15:00",end:"18:00"}],lessonIds:[RATE,physics]};
const weekly={...daily,type:"weekly",studyDays:[date],budgets:{[date]:120}};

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
  const payload={eventId:randomUUID(),form:weekly};
  await a.send(url+"/plans",{...payload,form:{...weekly,budgets:{[date]:10}}}).expect(400);
  const saved=(await a.send(url+"/plans",payload).expect(200)).body.plan;
  assert.equal((await a.send(url+"/plans",payload)).body.plan._id,saved._id);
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
});
