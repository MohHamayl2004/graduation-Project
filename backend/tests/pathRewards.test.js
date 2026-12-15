import assert from "node:assert/strict";
import test from "node:test";
import {applyStep, curriculum, pathView, pathEvidence} from "../services/learningPath.js";
import {buildPlan} from "../services/learningMapPlan.js";
import {unitLessons} from "../services/mathUnitCurriculum.js";

const subjects=curriculum("scientific");
const now=new Date("2026-03-01T10:00:00Z");
const first="math-u1-l1", second="math-u1-l2";
const start={subjectId:"math",mode:"zero",unitId:"math-u1",lessonId:first,budgets:Array(7).fill(60),hour:"17:00"};
const request=(code)=>Object.fromEntries(unitLessons.find(l=>l.code===code).activities.filter(a=>a.kind==="choice").map(a=>[a.id,a.correct]));

test("path results change future shared sessions without granting earlier mastery",()=>{
 const path=pathEvidence({[first]:{passed:true},[second]:{score:0}});
 const plan=buildPlan({subjects,stream:"scientific",request:start,now,path});
 assert.equal(plan.sessions[0].id,second);
 assert.equal(plan.sessions[0].kind,"revision");
 assert.ok(!plan.sessions.some(s=>s.id===first));
 assert.ok(!plan.mastery[first]);
});

test("local week boundaries, first passes, mastery gates and one-time unit rewards",()=>{
 const lessons=subjects[0].units[0].lessons;
 const record={nodes:{},xp:0,badges:[],grants:{}};
 const ctx={subjects,record,now,activity:{current:3,date:"2026-03-01"}};
 record.nodes[first]={passed:true};
 record.grants["pass-"+first]={at:+now,date:ctx.activity.date,kind:"pass"};
 for(const lesson of lessons.slice(1)){
  const id=lesson.id, code=id.slice(6).replace("-l","-");
  const answers=request(code);
  if(Object.keys(answers).length){
   applyStep(ctx,id,{kind:"practice",answers});
   applyStep(ctx,id,{kind:"quiz",answers});
   assert.ok(record.nodes[id].passed);
   assert.ok(!record.nodes[id].mastered);
  }else applyStep(ctx,id,{kind:"reading"});
 }
 const xp=record.xp;
 assert.equal(record.grants["unit-math-u1"].points,15);
 assert.equal(record.grants["challenge-2026-02-23"].points,15);
 assert.equal(record.grants["streak-three"].points,10);
 applyStep(ctx,second,{kind:"quiz",answers:request("1-2")});
 assert.equal(record.xp,xp);
 ctx.activity.date="2026-03-02";
 assert.equal(pathView(ctx).weekly.done,0);
});
