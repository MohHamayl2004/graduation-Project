import test from "node:test";
import assert from "node:assert/strict";
import {boardActivities,advanceBoard,partsFor,boardProgress} from "../shared/boards.js";
import {buildFocus} from "../shared/focusedPlan.js";
import {steps} from "../shared/planSteps.js";
const id="math-u1-l1", parts=partsFor(id), [p,...later]=parts, a={id:"explanation",minutes:12};
test("real and missing boards, ordered parts, independent progress",()=>{
  assert.equal(p.minutes,10);
  assert.deepEqual(boardActivities("math-u1-l2",[a]),[]);
  assert.deepEqual(boardActivities(id,[a],[p,{...p,code:"next"}]).map(x=>x.code),[p.code,"next"]);
  const node={play:{watched:1}};
  assert.equal(advanceBoard(id,node,{code:p.code,index:72},1),false);
  for(let index=0;index<73;index++)assert.ok(advanceBoard(id,node,{code:p.code,index},2));
  assert.deepEqual(parts.map(x=>x.code),["1-1-p1","1-1-p2","1-1-p3","1-1-p4"]);
  for(const {code,beats} of later){
    assert.equal(boardProgress(id,node.boards).completed,false); // a part is still to come
    for(let index=0;index<beats.length;index++)assert.ok(advanceBoard(id,node,{code,index},3));
  }
  assert.ok(boardProgress(id,node.boards).completed);
  assert.equal(node.play.watched,1);
});
test("session ranges partition all beats and legacy times stay unchanged",()=>{
  const date="2027-02-02";
  const plan=buildFocus({type:"daily",periodStart:date,goal:"regular",availability:[{date,start:"12:00",end:"12:05"},{date,start:"13:00",end:"16:00"}],lessonIds:[id]},"scientific");
  const planned=plan.sessions.flatMap(s=>s.activities.filter(x=>x.id==="board"));
  for(const {code,beats} of parts){
    const own=planned.filter(x=>x.code===code);
    assert.ok(own.length);
    assert.equal(own[0].from,0);
    own.slice(1).forEach((x,i)=>assert.equal(x.from,own[i].to));
    assert.equal(own.at(-1).to,beats.length);
  }
  assert.ok(planned.filter(x=>x.code===p.code).length>1,"a short first session splits the board");
  const old={sessions:[{lessonId:id,activities:[a]}]};
  const [row]=steps(old,{marks:[{id,videoDone:true}],books:[]});
  assert.ok(row.url.includes(p.code));assert.equal(row.done,false);assert.equal(a.minutes,12);
});

test("ratings wait for lesson, day and plan milestones across split sessions",async()=>{
  const {evaluationStages}=await import("../shared/planSteps.js");
  const row=(lessonId,date,done)=>({s:{lessonId,date},done});
  const rows=[row("a","2027-02-01",true),row("b","2027-02-01",false),row("b","2027-02-02",false),{rest:5}];
  const today="2027-02-02";
  const stage=evaluationStages(rows,today);
  assert.deepEqual([...stage.finished],["a"]);
  assert.deepEqual([...stage.days],["2027-02-01"]);
  assert.equal(stage.complete,false);
  rows[2].done=true;
  assert.equal(evaluationStages(rows,today).finished.has("b"),false);
  rows[1].done=true;
  assert.equal(evaluationStages(rows,today).complete,true);
  assert.equal(evaluationStages([],today).complete,false);
});
