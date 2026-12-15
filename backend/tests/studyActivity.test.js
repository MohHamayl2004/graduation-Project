import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import express from "express";
import request from "supertest";
import { randomBytes } from "node:crypto";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";
import { errorHandler } from "../middleware/errorMiddleware.js";
import User from "../models/User.js";
import { signToken } from "../services/tokenService.js";
import activityRoutes from "../routes/activityRoutes.js";
import { activitySummary, getActivity, pulse, saveSettings, validateSettings } from "../services/studyActivity.js";

const initial = new Date("2026-01-01T21:59:55.000Z");
const later = s => new Date(initial.getTime() + s * 1000);
const entry = { lessonId: "math-u1-l1", kind: "book", sessionId: "book-window", seq: 1 };
const met = { goal: 10, ms: 600000, met: true, subjects: { math: 600000 }, protection: true };
const day = d => "2026-01-" + String(d).padStart(2, "0");
const noon = d => new Date(day(d) + "T12:00:00Z");

test("existing students get no goal or streak just for visiting, and local day boundaries use the chosen timezone", () => {
  assert.equal(activitySummary(null, initial).goal, 10);
  assert.equal(activitySummary({}, initial).current, 0);
  assert.equal(activitySummary({}, initial).date, day(1));
  assert.equal(activitySummary({}, later(5)).date, day(2));
  assert.equal(activitySummary({ timezone: "UTC" }, later(5)).date, day(1));
  assert.equal(activitySummary({}, later(5)).days.length, 7);
});

test("the current run survives today until midnight and resets after missing a day, preserving records", () => {
  const ledger = { [day(1)]: met, [day(2)]: met, [day(5)]: met };
  assert.equal(activitySummary({ ledger }, noon(3)).current, 2);
  assert.equal(activitySummary({ ledger }, noon(4)).current, 0);
  const result = activitySummary({ ledger }, noon(5));
  assert.equal(result.current, 1);
  assert.equal(result.longest, 2);
  assert.equal(result.week, 1800);
  assert.equal(result.subjects.math, 1800);
  assert.equal(activitySummary({ ledger }, noon(12)).week, 0);
  assert.equal(activitySummary({ ledger }, noon(12)).month, 1800);
});

test("seven earned days shield one gap, without adding a fake day, and only when enabled", () => {
  const ledger = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [day(i+1), met]));
  assert.ok(activitySummary({ ledger }, noon(8)).protectionAvailable);
  const protectedRun = activitySummary({ ledger }, noon(9));
  assert.equal(protectedRun.current, 7);
  assert.equal(protectedRun.protectionAvailable, false);
  assert.deepEqual(protectedRun.protectedDates, [day(8)]);
  assert.equal(protectedRun.days.at(-2).met, false);
  ledger[day(9)] = met;
  assert.equal(activitySummary({ ledger }, noon(9)).current, 8);
  assert.equal(activitySummary({ ledger }, noon(11)).current, 0);
  ledger[day(7)] = { ...met, protection: false };
  assert.equal(activitySummary({ ledger }, noon(9)).current, 1);
});

test("settings and pulses reject unsupported preferences, forged credit, foreign branches and invalid video positions", () => {
  for (const invalid of [
    {}, null, {goal: -1}, {goal: 181}, {goal: 1.5}, {reminder: "24:10"}, {protection: "yes"},
    {timezone:"Wrong/City"}, {timezone:"+03:00"}, {owner:"someone"}, {current: 9},
  ]) assert.throws(() => validateSettings(invalid), { code: "INVALID_ACTIVITY" });
  const user = { stream: "scientific" };
  for (const patch of [
    {duration:60}, {owner: 1}, {seq:0}, {sessionId:"__proto__.$"}, {kind:"timer"}, {kind:"video"},
    {kind:"video", position:-1}, {kind:"video",position:NaN}, {lessonId:"artsMath-u1-l1"},
    {kind:"video", position:253}, {kind:"video", position:30,lessonId:"math-u1-l2"},
  ]) assert.throws(() => pulse(user, {...entry,...patch}), /غير/);
});

test("real database activity: concurrent tabs, retries, midnight split, gaps, video seeks, owner isolation and auth", {
  skip: !process.env.MONGO_URI_TEST,
}, async t => {
  await connectTestDatabase();
  t.after(disconnectTestDatabase);
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  t.after(() => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
  });
  const user = await User.create({
    fullName:"Activity Student", email:randomBytes(12).toString("hex")+"@example.com",
    passwordHash:"unused", stream:"scientific",
  });
  const auth = "Bearer " + await signToken(user._id);
  const app = express();
  app.use(express.json(), activityRoutes, errorHandler);
  const api = request(app);
  await api.get("/").expect(401);
  await api.get("/").set("Authorization",auth).expect(200);
  await api.post("/pulse").set("Authorization",auth).send({...entry,lessonId:"artsMath-u1-l1"}).expect(403);
  await api.put("/settings").set("Authorization",auth).send({owner:user.id}).expect(400);
  await api.put("/settings").set("Authorization",auth).send({goal:1,reminder:"19:30"}).expect(200);
  const send = (seq, seconds, patch={}) => pulse(user, {...entry,seq,...patch}, later(seconds));
  const second = { sessionId:"another-tab" };
  await Promise.all([send(1,0),send(1,0,second)]);
  await Promise.all([send(2,10),send(2,10),send(2,10,second)]);
  const split = await getActivity(user, later(10));
  assert.equal(split.days.at(-2).seconds,5);
  assert.equal(split.today,5);
  assert.equal(split.week,10);
  assert.equal(split.reminder,"19:30");
  assert.equal((await send(2,14)).credited,0);
  assert.equal((await send(3,50)).credited,0);
  const video = (seq, seconds, position) => send(seq,seconds,{kind:"video",position});
  assert.equal((await video(4,55,0)).credited,0);
  assert.equal((await video(5,60,100)).credited,0);
  assert.equal((await video(6,65,100)).credited,0);
  assert.equal((await video(7,70,105)).credited,5);
  await video(8,95,130);
  const earned = await video(9,120,155);
  assert.equal(earned.today,60);
  assert.equal(earned.current,1);
  assert.deepEqual(earned.todaySubjects,{math:60});
  assert.equal((await saveSettings(user,{goal:60},later(130))).current,1);
  assert.equal((await getActivity({_id:new mongoose.Types.ObjectId()},later(130))).week,0);
  const restored = await api.get("/").set("Authorization",auth).expect(200);
  assert.equal(restored.body.goal,60);
  assert.equal(restored.body.reminder,"19:30");
});
