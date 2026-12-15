import test from "node:test";
import assert from "node:assert/strict";
import { subjectsFor, week, nextSession } from "../shared/learningMap.js";
test("independent starts, previous work and time limits", () => {
  const subjects = subjectsFor("scientific");
  const starts = { math: "math-u3-l1", physics: "physics-u1-l1" };
  const preview = (n) =>
    week(subjects, starts, Array(7).fill(n), "17:00", ["math-u3-l2"], "2026-12-15", "15:00");
  assert.equal(preview(29).length, 0);
  assert.equal(preview(45).length, 7);
  const sessions = preview(60);
  assert.equal(sessions.length, 14);
  assert.deepEqual(
    sessions.slice(0, 3).map((s) => s.id),
    ["math-u3-l1", "physics-u1-l1", "math-u3-l3"],
  );
  assert.equal(sessions[0].end, sessions[1].start);
  assert.equal(nextSession({ sessions }, ["math-u3-l1"], new Date("2026-12-15T12:00Z")).id, "physics-u1-l1");
  assert.equal(subjectsFor("hotel").length, 0);
});
