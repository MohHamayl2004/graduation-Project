import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";
import { errorHandler } from "../middleware/errorMiddleware.js";
import LearningAssessment from "../models/LearningAssessment.js";
import learningRoutes from "../routes/learningRoutes.js";
import { activityDistribution, buildPlan, curriculum, placementQuestions } from "../services/learningMapPlan.js";
import { rateOfChangeQuiz } from "../../src/data/quizzes/rateOfChange.js";
import { coverageFor } from "../../shared/learningMap.js";

const stream = "scientific";
const subjects = curriculum(stream);
const now = new Date("2026-03-01T10:00:00Z");
const basic = { budgets: Array(7).fill(60), hour: "17:00" };
const math = {
  ...basic,
  subjectId: "math",
  mode: "continue",
  unitId: "math-u1",
  lessonId: "math-u1-l2",
  topicId: "math-u1-l2-t3",
};
const planFor = (request, previous, extra = {}) =>
  buildPlan({ stream, subjects, request, previous, now, ...extra });
test("only submitted preferences personalize new subjects or an explicitly updated plan", () => {
  const draft = { version: "v1", scores: { V: 16, A: 0, R: 0, K: 0 }, completedAt: null };
  const assessment = { ...draft, completedAt: now };
  const balanced = planFor(math);
  assert.equal(balanced.activityProfiles.math, null);
  assert.deepEqual(planFor(math, null, { assessment: draft }).sessions, balanced.sessions);
  const personal = planFor(math, null, { assessment });
  const existing = planFor(math, balanced, { assessment });
  assert.deepEqual(existing.sessions, balanced.sessions);
  const updated = activityDistribution(balanced, balanced, assessment, true);
  assert.deepEqual(updated.sessions, personal.sessions);
  assert.notDeepEqual(updated.sessions[0].activities, balanced.sessions[0].activities);
  for (const [i, { activities, ...session }] of updated.sessions.entries()) {
    const { activities: old, ...original } = balanced.sessions[i];
    assert.deepEqual(session, original);
    const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    assert.equal(activities.reduce((n, a) => n + a.minutes, 0), minutes(session.end) - minutes(session.start));
  }
});

const questions = placementQuestions(subjects, math.subjectId, math.lessonId);
const answers = Object.fromEntries(
  questions.map((q) => [
    q.id,
    q.id === "1-1:secant"
      ? q.choices.find((c) => c.label.includes("القاطع")).id
      : rateOfChangeQuiz.questions.find((item) => q.id === "rate:" + item.id).answer,
  ]),
);

test("coverage separates official listings, plannable outlines, and digital content", () => {
  assert.ok(coverageFor("scientific").officialIds.includes("biology"));
  assert.deepEqual(coverageFor("scientific").contentIds, ["math"]);
  assert.equal(coverageFor("hotel").planningIds.length, 0);
  const sharia = curriculum("sharia");
  assert.ok(sharia.some((s) => s.id === "arabic"));
  assert.equal(new Set(sharia.find((s) => s.id === "literature").units.map((u) => u.term)).size, 2);
  assert.ok(sharia.every((s) => !s.contentCount));
  assert.deepEqual(placementQuestions(sharia, "arabic", "arabic-u1-l2"), []);
});

test("placement hides keys, tracks weak prerequisites, and protects evidence during edits", () => {
  assert.ok(questions.length >= 5 && questions.length <= 10);
  assert.ok(questions.every((q) => !("key" in q) && !("explanation" in q)));
  const wrong = Object.fromEntries(
    questions.map((q) => [q.id, q.choices.find((c) => c.id !== answers[q.id]).id]),
  );
  const weak = planFor({ ...math, answers: wrong });
  assert.equal(weak.configurations.math.placement.correct, 0);
  assert.equal(weak.configurations.math.placement.recommendedLessonId, "math-u1-l1");
  assert.equal(weak.sessions[0].kind, "revision");
  assert.equal(weak.sessions[0].end, "17:15");
  assert.equal(weak.sessions[1].topicLabel, "قاعدة القوة");
  const strong = planFor({ ...math, answers });
  assert.equal(strong.mastery["math-u1-l1"].level, "strong");
  assert.equal(strong.sessions[0].id, "math-u1-l2");
  assert.deepEqual(planFor(math, strong).configurations.math.placement, strong.configurations.math.placement);
  const edited = planFor({ subjectId: "math", mode: "zero" }, strong);
  assert.equal(edited.mastery["math-u1-l1"].level, "strong");
  assert.equal(edited.configurations.math.placement.status, "not_required");
  assert.equal(edited.sessions[0].id, "math-u1-l1");
});

test("skipping records prior study only, completed books stay done, and subjects share one date-limited budget", () => {
  const skipped = planFor(math);
  assert.deepEqual(skipped.configurations.math.selfReported, ["math-u1-l1"]);
  assert.equal(skipped.configurations.math.placement.status, "skipped");
  assert.deepEqual(skipped.mastery, {});
  assert.ok(skipped.sessions.some((s) => s.kind === "revision"));
  const combined = planFor(
    { subjectId: "physics", mode: "zero", targetGrade: 90, examDate: "2026-03-02" },
    skipped,
    {
      books: [{ lessonId: "1-2", finishedAt: now, attempts: [] }],
    },
  );
  assert.equal(combined.sessions[0].id, "math-u1-l3");
  assert.equal(combined.sessions[1].id, "physics-u1-l1");
  assert.ok(combined.sessions.every((s) => s.date <= combined.examDate && s.end <= "18:00"));
  const rescheduled = planFor({ ...basic, hour: "11:00", examDate: null }, combined);
  assert.deepEqual(rescheduled.configurations, combined.configurations);
  assert.equal(rescheduled.sessions[0].date, "2026-03-02");
});

test("unknown IDs, edition mismatches, invalid dates, mixed choices and forged answers are rejected", () => {
  for (const patch of [
    { subjectId: "artsMath" },
    { unitId: "math-u2" },
    { lessonId: "arabic-u1-l2" },
    { topicId: "math-u1-l3-t1" },
    { mode: "zero" },
    { targetGrade: 101 },
    { examDate: "2026-02-30" },
    { answers: { ...answers, "1-1:secant": "fake" } },
    { starts: { math: "math-u1-l1" } },
    { budgets: [90] },
    { curriculumVersion: "unknown" },
    { hour: "23:30" },
  ])
    assert.throws(() => planFor({ ...math, ...patch }), { code: "INVALID_PLAN" });
  assert.throws(() => placementQuestions(subjects, "math", "artsMath-u1-l3"), { code: "INVALID_PLAN" });
});

test(
  "real database stores partial maps, isolates owners, and keeps reading checkoffs separate",
  {
    skip: !process.env.MONGO_URI_TEST,
  },
  async (t) => {
    await connectTestDatabase();
    t.after(disconnectTestDatabase);
    const first = new mongoose.Types.ObjectId(),
      second = new mongoose.Types.ObjectId();
    const app = express();
    app.use(
      express.json(),
      (req, _res, next) => {
        req.user = { _id: req.get("x-test-student") === "b" ? second : first, stream };
        next();
      },
      learningRoutes,
      errorHandler,
    );
    const api = request(app);
    const {
      body: { plan },
    } = await api
      .put("/")
      .send({ ...math, answers, owner: String(second) })
      .expect(200);
    assert.equal(plan.owner, String(first));
    assert.equal(plan.revision, 1);
    await api.put("/preferences").send({ expectedRevision: 1 }).expect(409);
    const scores = { V: 16, A: 0, R: 0, K: 0 };
    await LearningAssessment.create({ owner: first, scores, version: "v1", completedAt: now });
    assert.equal(
      (
        await api
          .get("/")
          .set("x-test-student", "b")
          .query({ owner: String(first) })
      ).body.plan,
      null,
    );
    await api.put("/").send({ subjectId: "physics", mode: "zero", expectedRevision: 0 }).expect(409);
    await api.put("/").send({ subjectId: "physics", mode: "zero", expectedRevision: 1 }).expect(200);
    await api.put("/log").set("x-test-student", "b").send({ lessonId: "physics-u1-l1" }).expect(400);
    await api.put("/log").send({ lessonId: "math-u1-l2" }).expect(400);
    await api.put("/log").send({ lessonId: "physics-u1-l1" }).expect(200);
    const { body } = await api.get("/").expect(200);
    assert.equal(body.plan.activityProfiles.math, null);
    assert.deepEqual(body.plan.activityProfiles.physics.scores, scores);
    await api.put("/preferences").send({ expectedRevision: 1 }).expect(409);
    const refreshed = await api.put("/preferences").send({ expectedRevision: body.plan.revision, scores: { K: 50 } }).expect(200);
    assert.deepEqual(refreshed.body.plan.activityProfiles.math.scores, scores);
    for (const field of ["reportedDone", "mastery", "placements", "configurations", "starts", "hour", "budgets"])
      assert.deepEqual(refreshed.body.plan[field], body.plan[field]);
    assert.deepEqual(body.plan.reportedDone, ["physics-u1-l1"]);
    assert.ok(!body.plan.sessions.some((s) => s.id === "physics-u1-l1"));
    assert.deepEqual(body.done, []);
    assert.equal(body.plan.configurations.math.placement.correct, questions.length);
    assert.equal(body.mastery["math-u1-l1"].level, "strong");
    assert.equal(body.mastery["physics-u1-l1"], undefined);
    const { body: changed } = await api
      .put("/")
      .send({ ...basic, hour: "18:00" })
      .expect(200);
    assert.ok(!changed.plan.sessions.some((s) => s.id === "physics-u1-l1"));
  },
);

test("Ministry quiz answers count for their lesson, once per question", async () => {
  const { learningEvidence } = await import("../services/learningMapPlan.js");
  const { subjectsFor } = await import("../../shared/learningMap.js");
  const answer = (correct) => [{ questionId: "q1", choice: "أ", correct }];
  const { mastery } = learningEvidence(subjectsFor("scientific"), [], [
    { quizId: "ministry-1-3-1", answers: answer(true) },
    { quizId: "ministry-1-3-1", answers: answer(false) },
    { quizId: "no-such-quiz", answers: answer(true) },
  ], []);
  assert.deepEqual(Object.keys(mastery), ["math-u1-l3"]);
  assert.equal(mastery["math-u1-l3"].answered, 1);
});
