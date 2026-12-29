import test from "node:test";
import assert from "node:assert/strict";
import {SpeechGate} from "../src/voice/speechGate.js";

const frame=(value=0)=>new Int16Array(800).fill(value).buffer;
test("silence does not start a paid turn; the first syllable survives detection",()=>{
  const gate=new SpeechGate();
  for(let i=0;i<200;i++)assert.equal(gate.push(frame(80),false),undefined);
  const first=frame(800);
  assert.equal(gate.push(first,false),undefined);
  const start=gate.push(frame(850),false);
  assert.ok(start.start&&start.frames.includes(first));
  assert.equal(start.frames.length,7);
  for(let i=0;i<20;i++)assert.ok(!gate.push(frame(),false).end);
  assert.ok(!gate.push(frame(950),false).end);
  for(let i=0;i<22;i++)assert.ok(!gate.push(frame(),false).end);
  assert.equal(gate.push(frame(),false).end,true);
  assert.equal(gate.active,false);
});
test("barge-in requires sustained speech above residual playback noise",()=>{
  const gate=new SpeechGate();
  for(let i=0;i<35;i++)assert.equal(gate.push(frame(500),true),undefined);
  assert.equal(gate.push(frame(1500),true),undefined);
  assert.equal(gate.push(frame(1800),true),undefined);
  assert.ok(gate.push(frame(1700),true).start);
  gate.reset();
  assert.equal(gate.push(frame(),true),undefined);
});
