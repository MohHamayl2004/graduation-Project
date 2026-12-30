import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import request from "supertest";
import {createApp} from "../app.js";
import {signToken} from "../services/tokenService.js";
import User from "../models/User.js";
import {connectTestDatabase,disconnectTestDatabase} from "./helpers/testDatabase.js";
import {EventEmitter} from "node:events";
import {voiceFailure,pageContext,setup,session} from "../voice/live.js";
import {consume} from "../voice/routes.js";
import {resolveTool,reportDestination,explicitCommand,requestedReport,reportText} from "../voice/tools.js";
import {studySnapshot} from "../routes/selectedStudyRoutes.js";
import {localDate} from "../../shared/learningMap.js";

test("voice context accepts only visible board fields and rejects unsafe tool calls",async()=>{
  const page=pageContext({token:"secret",board:{step:3,equation:"س",answer:"secret",solution:"secret"}});
  assert.doesNotMatch(JSON.stringify(page),/secret/);
  assert.equal(page.board.equation,"س");
  for(const args of [{action:"admin"},{action:"lesson",owner:"other"},{action:"home",url:"javascript:"},{action:"submit"},{action:"constructor"}]){
    assert.ok((await resolveTool(args,{})).error);
  }
  assert.equal(explicitCommand("يا نبراس افتحلي صفحة الاختبارات").action,"tests");
  assert.equal(explicitCommand("وديني عصفحة الخطة الدراسية").action,"plan");
  assert.equal(explicitCommand("افتحلي صفحة متابعة التقدم").action,"openProgress");
  assert.equal((await reportDestination({action:"today"},{pending:1},{})).url,"/study-plan");
  assert.equal((await reportDestination({action:"late"},{count:2},{})).url,"/dashboard?view=overdue");
  assert.equal(await reportDestination({action:"today"},{pending:1},{question:"شو خطتي بدون ما تفتح الصفحة"}),undefined);
  assert.equal(explicitCommand("افتح دروسي").action,"courses");
  assert.equal(explicitCommand("افتح لوحة الإدارة"),undefined);
  assert.equal(explicitCommand("لا تفتح دروسي"),undefined);
  assert.equal(requestedReport("شو عندي بخطتي لليوم؟"),"today");
  assert.equal(requestedReport("What's my schedule today?"),"today");
  assert.equal(setup({language:"en",voice:"Kore"}).setup.generationConfig.speechConfig.languageCode,"en-US");
});

test("student-only single-use grants, preferences and bounded real study reports",async t=>{
  process.env.JWT_SECRET=randomUUID()+randomUUID();
  process.env.GEMINI_API_KEY="test-only";
  process.env.NIPRAS_VOICE_ENABLED="true";
  await connectTestDatabase();t.after(disconnectTestDatabase);
  const api=request(createApp());
  async function student(){
    const user=await User.create({email:randomUUID()+"@example.invalid",passwordHash:"unused",fullName:"طالب تجربة",stream:"scientific",verifiedAt:new Date()});
    const token=await signToken(user._id);
    return {user,call:(method,path="/voice")=>api[method]("/api"+path).auth(token,{type:"bearer"})};
  }
  await api.post("/api/voice/ticket").expect(401);
  const a=await student(),b=await student();
  const prefs={language:"en",sound:false,hidden:false,volume:.5,voice:"Kore"};
  await a.call("put").send({...prefs,voice:"invalid"}).expect(400);
  await a.call("put").send(prefs).expect(200);
  assert.deepEqual((await a.call("get")).body.prefs,prefs);
  assert.equal((await b.call("get")).body.prefs.language,"ar");
  const {body}=await a.call("post","/voice/ticket").expect(200);
  assert.equal(String(consume(body.ticket)._id),String(a.user._id));
  assert.equal(consume(body.ticket),null);
  // Simulate a delayed AudioWorklet packet after the student's end signal.
  const grant=await a.call("post","/voice/ticket").expect(200);
  const incoming=[],outgoing=[];
  const client=Object.assign(new EventEmitter(),{readyState:1,send:x=>incoming.push(JSON.parse(x)),close(){this.emit("close")}});
  const upstream=Object.assign(new EventEmitter(),{readyState:1,send:x=>outgoing.push(JSON.parse(x)),terminate(){}});
  session(client,()=>upstream);
  t.after(()=>client.close());
  client.emit("message",JSON.stringify({type:"begin",ticket:grant.body.ticket,prefs,mic:true,page:{path:"/lectures"}}),false);
  upstream.emit("message",JSON.stringify({setupComplete:{}}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(incoming.at(-1).ready,true);
  assert.ok(!outgoing.some(m=>m.realtimeInput?.text));
  client.emit("message",Buffer.alloc(3200),true);
  client.emit("message",JSON.stringify({type:"end"}),false);
  client.emit("message",Buffer.alloc(3200),true);
  const segment=(text,interactionStatus)=>upstream.emit("message",JSON.stringify({serverContent:{
    outputTranscription:{text},modelTurn:{parts:[{inlineData:{mimeType:"audio/pcm",data:"AAA="}}]},
    turnComplete:true,interactionStatus
  }}));
  segment("سالب 16 زائد 18 بتعطينا","IN_PROGRESS");
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(incoming.at(-1),{text:"سالب 16 زائد 18 بتعطينا"});
  assert.equal(incoming.some(m=>m.done),false);
  segment(" ٢.","IDLE");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(outgoing.filter(m=>m.realtimeInput?.audio).length,1);
  assert.deepEqual(incoming.slice(-2),[{text:" ٢."},{done:true}]);
  assert.equal(incoming.filter(m=>m.done).length,1);
  const second=await a.call("post","/voice/ticket").expect(200);
  client.emit("message",JSON.stringify({type:"begin",ticket:second.body.ticket,prefs:{...prefs,sound:true},text:"كم؟",page:{path:"/lectures"}}),false);
  segment("الناتج هو","IDLE");
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(incoming.slice(-2),[{audio:"AAA="},{done:true,unfinished:true}]);
  client.close();
  const date=localDate(),id="math-u1-l1";
  await a.call("post","/selected-study/plans").send({eventId:randomUUID(),form:{type:"daily",periodStart:date,goal:"regular",availability:[{date,start:"15:00",end:"18:00"}],lessonIds:[id],examCount:5}}).expect(200);
  const ctx={user:a.user,page:{lesson:id},snapshot:()=>studySnapshot(a.user)};
  const plan=await resolveTool({action:"today"},ctx);
  assert.ok(plan.pending>0);
  for(const [action,tab] of [["results","results"],["mistakes","errors"],["remaining","bank"]]){
    const destination=await reportDestination({action,subject:"الرياضيات"},await resolveTool({action},ctx),ctx);
    assert.equal(destination.url,"/quizzes?subject=math&tab="+tab+(tab==="bank"?"&id="+id:""));
  }
  assert.match(reportText("today",plan,false),/متوسط التغير/);
  assert.equal((await resolveTool({action:"today"},{...ctx,snapshot:()=>studySnapshot(b.user)})).pending,0);
  assert.equal((await resolveTool({action:"lesson",lesson:"متوسط التغير"},ctx)).url,"/lectures?lesson="+id);
  assert.equal((await resolveTool({action:"subject",subject:"الرياضيات"},ctx)).url,"/lectures?subject=math");
  assert.match((await resolveTool({action:"book"},ctx)).url,/^\/lesson/);
  assert.match((await resolveTool({action:"continue"},ctx)).url,/plan=/);
  for(const action of ["results","today","progress","catalog","mistakes","remaining","recommendations"]){
    const report=await resolveTool({action},ctx);
    assert.doesNotMatch(JSON.stringify(report),/solution|answerKey|password|@example|correctAnswer|sourceKey|choices/i);
  }
  process.env.NIPRAS_VOICE_ENABLED="false";
  await a.call("post","/voice/ticket").expect(503);
});

test("voice distinguishes provider limits from network disconnects without disclosing upstream details",()=>{
  assert.equal(voiceFailure(1011,Buffer.from("Quota exceeded, check billing")),"quota");
  assert.equal(voiceFailure(429),"quota");
  assert.equal(voiceFailure(1011,"internal error"),"service");
  assert.equal(voiceFailure(1008),"configuration");
  assert.equal(voiceFailure(1006),"connection");
});
