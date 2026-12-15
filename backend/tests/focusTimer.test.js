import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import mongoose from "mongoose";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";
import { errorHandler } from "../middleware/errorMiddleware.js";
import focusRoutes from "../routes/focusRoutes.js";
import { initialTimer, transition, syncTimer, FocusTimer } from "../services/focusTimer.js";

const minute = 60000;
function tick(timer, action, now, settings) {
  return transition(timer, action ? { action, revision: timer.revision, settings } : null, "scientific", now);
}

test("focus requires authenticated feature access", async () => {
  const app = express().use(focusRoutes, errorHandler);
  await request(app).get("/").expect(401);
  await request(app).put("/").expect(401);
});

test("pause preserves only elapsed focus, breaks and skips never complete sessions", () => {
  const working = tick(initialTimer(), "start", 0);
  assert.equal(working.endsAt, 25 * minute);
  const paused = tick(working, "pause", 13500);
  assert.equal(tick(paused, null, 999999999), paused);
  const resumed = tick(paused, "resume", 3 * minute);
  assert.equal(resumed.endsAt, 28 * minute - 13500);
  const skipped = tick(resumed, "skip", 4 * minute);
  assert.equal(skipped.completed, 0);
  assert.equal(skipped.focusMs, 73500);
  assert.equal(skipped.phase, "short");
  const rest = tick(skipped, "start", 4 * minute);
  const back = tick(rest, null, 9 * minute);
  assert.equal(back.focusMs, skipped.focusMs);
  assert.equal(back.phase, "focus");
  const reset = tick(tick(back, "start", 10 * minute), "reset", 11 * minute);
  assert.equal(reset.remainingMs, 25 * minute);
  assert.equal(reset.focusMs, skipped.focusMs + minute);
  assert.equal(reset.completed, 0);
});

test("four completed focus sessions lead to a long break, with no drift after a delayed refresh", () => {
  let timer = tick(initialTimer(), "start", 0, { focus: 50, auto: true, sound: true, subjectId: "math" });
  for (let i = 1; i <= 4; i++) {
    const boundary = timer.endsAt;
    timer = tick(timer, null, boundary + 7000);
    assert.equal(timer.endsAt, boundary + (i === 4 ? 15 : 5) * minute);
    assert.equal(timer.phase, i === 4 ? "long" : "short");
    assert.equal(timer.completed, i);
    assert.equal(timer.focusMs, i * 50 * minute);
    timer = tick(timer, null, timer.endsAt);
  }
  assert.equal(timer.recent.length, 8);
  assert.equal(timer.status, "running");
  const overnight = tick(timer, null, timer.endsAt + 24 * 60 * minute);
  assert.equal(overnight.status, "ready");
  assert.equal(overnight.completed, 5);
});

test("rejects forged durations, foreign subjects, stale writes and injected timer state", () => {
  for (const settings of [
    { focus: 0 },
    { focus: "25" },
    { short: 181 },
    { long: -1 },
    { sound: 1 },
    { subjectId: "artsMath" },
    { completed: 20 },
    { endsAt: 0 },
  ]) {
    assert.throws(() => tick(initialTimer(), "start", 0, settings), { code: "INVALID_TIMER" });
  }
  const configured = tick(initialTimer(), "configure", 0, { focus: 17, short: 3, long: 9 });
  assert.equal(configured.remainingMs, 17 * minute);
  assert.throws(() => transition(configured, { action: "start", revision: 0 }, "scientific", 1), {
    code: "TIMER_CHANGED",
  });
  assert.throws(() => tick(tick(configured, "start", 0), "start", 1), { code: "TIMER_CHANGED" });
});

test(
  "real database handles simultaneous tabs, refresh and student isolation",
  {
    skip: !process.env.MONGO_URI_TEST,
  },
  async (t) => {
    await connectTestDatabase();
    t.after(disconnectTestDatabase);
    const student = { _id: new mongoose.Types.ObjectId(), stream: "scientific" };
    const other = { ...student, _id: new mongoose.Types.ObjectId() };
    const start = () =>
      syncTimer(student, { action: "start", revision: 0, owner: other._id, settings: { focus: 1 } }, 0);
    const attempts = await Promise.allSettled([start(), start()]);
    assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 1);
    assert.equal(attempts.find((a) => a.status === "rejected").reason.code, "TIMER_CHANGED");
    const reload = await syncTimer(student, null, 23000);
    assert.equal(reload.timer.endsAt, minute);
    const completions = await Promise.all([
      syncTimer(student, null, minute),
      syncTimer(student, null, minute),
    ]);
    assert.equal(completions.filter((r) => r.advanced).length, 1);
    assert.equal(await FocusTimer.countDocuments({ owner: student._id }), 1);
    assert.equal((await syncTimer(student, null, 62000)).timer.completed, 1);
    assert.deepEqual((await syncTimer(other, null, minute)).timer, initialTimer());
  },
);
