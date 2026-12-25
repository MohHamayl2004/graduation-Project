import test from "node:test";
import assert from "node:assert/strict";
import {steps,resolveStep,overview} from "../shared/planSteps.js";
const s={date:"2027-01-01",lessonId:"math-u1-l1",end:"12:30",activities:["practice","quiz","summary"].map(id=>({id}))};
const p={_id:"one",createdAt:"2026-12-01",sessions:[s,{...s,date:"2027-01-03"}],breaks:[{date:s.date,start:s.end,minutes:5}]};
const data={marks:[{id:s.lessonId,state:"available",hasVideo:true,resources:{summary:true}}],books:[],rate:{}};
test("sequence, lock, break, rest day and overdue",()=>{
 const rows=steps(p,data);
 assert.equal(rows[0].phase,"practice");
 assert.ok(rows[1].lock);
 assert.equal(rows[3].rest,5);
 const view=overview(rows,"2027-01-02");
 assert.equal(view.late,rows[0]);
 assert.equal(view.upcoming,rows[4]);
 assert.equal(view.percent,0);
});
test("copied activity requires exact plan, day, lesson and session",()=>{
 const rows=steps(p,data);
 const q=new URLSearchParams(rows[4].query);
 assert.equal(resolveStep(rows,q),rows[4]);
 for(const k of q.keys()){
   const bad=new URLSearchParams(q);bad.set(k,"missing");
   assert.equal(resolveStep(rows,bad),undefined);
 }
});
test("previous completion does not finish a review",()=>{
 const old={...data,marks:[{...data.marks[0],practice:true,videoDone:true,state:"completed"}],rate:{summary:true}};
 assert.equal(overview(steps(p,old)).percent,100);
 assert.equal(overview(steps({...p,sessions:[{...s,review:true}]},old)).percent,0);
});
