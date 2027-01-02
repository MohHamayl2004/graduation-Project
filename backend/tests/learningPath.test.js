import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import request from "supertest";
import { createApp } from "../app.js";
import User from "../models/User.js";
import MapPlan from "../models/MapPlan.js";
import { signToken } from "../services/tokenService.js";
import { unitLessons } from "../services/mathUnitCurriculum.js";
import { LearningPath, criteria, recordVideo, videoAsset, pathKey } from "../services/learningPath.js";
import { rateOfChangeQuiz } from "../../src/data/quizzes/rateOfChange.js";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";

const first = rateOfChangeQuiz.studyLessonId;
const second = "math-u1-l2";
const third = "math-u1-l3";
const lesson = (view, id) =>
  view.subjects
    .flatMap((s) => s.units)
    .flatMap((u) => u.lessons)
    .find((l) => l.id === id);
const quizAnswers = (correct = true) =>
  Object.fromEntries(
    rateOfChangeQuiz.questions.slice(0, 5).map((q) => {
      const answer = q.choices.findIndex((c) => c.key === q.answer);
      return [q.id, correct ? answer : (answer + 1) % q.choices.length];
    }),
  );
const practiceAnswers = (code) =>
  Object.fromEntries(
    unitLessons
      .find((l) => l.code === code)
      .activities.filter((a) => a.kind === "choice")
      .map((a) => [a.id, a.correct]),
  );

test("lesson rules override subject and default pass and video thresholds", () => {
  assert.deepEqual(criteria("math", first), { pass: 70, threshold: 0.9 });
  const rules = { default: { pass: 50, threshold: 0.65 }, math: { pass: 75 }, [first]: { threshold: 0.95 } };
  assert.deepEqual(criteria("math", first, rules), { pass: 75, threshold: 0.95 });
  assert.deepEqual(criteria("math", second, rules), { pass: 75, threshold: 0.65 });
  assert.deepEqual(criteria("math", third, { math: { pass: 110, threshold: -0.3 } }), {
    pass: 70,
    threshold: 0.9,
  });
});

test("video coverage is unique, rate-aware and excludes seeks, stale heartbeats and skipped sections", () => {
  const node = {};
  const beat = (sec, position, rate = 1, seeking = false) =>
    recordVideo(node, { position, rate, seeking }, new Date(100000 + sec * 1000));
  beat(0, 0);
  beat(5, 5);
  beat(7, 100, 2, true);
  beat(12, 110, 2);
  beat(13, 100, 2, true);
  beat(18, 110, 2);
  beat(60, 120);
  beat(61, 220);
  assert.equal(node.play.resume, 220);
  assert.deepEqual(node.play.ranges, [
    [0, 5],
    [100, 110],
  ]);
  assert.ok(Math.abs(node.play.watched - 15 / videoAsset.duration) < 0.000001);
  assert.throws(() => beat(62, -1), { code: "PATH_INPUT" });
  assert.throws(() => beat(62, videoAsset.duration + 5), { code: "PATH_INPUT" });
  assert.throws(() => beat(62, 1, 10), { code: "PATH_INPUT" });
});

test("learning path requires a valid student session for both reads and writes", async () => {
  const api = request(createApp());
  await api.get("/api/path").expect(401);
  await api
    .post("/api/path/" + first)
    .send({ kind: "reading" })
    .expect(401);
});

async function student(stream) {
  const user = await User.create({
    email: randomUUID() + "@example.invalid",
    niprasId: "NIP-" + Math.floor(1000000 + Math.random() * 9000000),
    fullName: "طالب تجريبي",
    grade: "12",
    city: "القدس",
    language: "ar",
    stream,
    verifiedAt: new Date(),
    passwordHash: randomBytes(32).toString("hex"),
    subscription: {
      tier: "monthly",
      status: "ACTIVE",
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 86400000),
    },
  });
  const token = await signToken(user._id, user.role, user.niprasId);
  const api = request(createApp());
  const auth = (req) => req.set("Authorization", "Bearer " + token);
  return {
    user,
    report: async () => (await auth(api.get("/api/learning")).expect(200)).body,
    view: async (query = {}) => (await auth(api.get("/api/path")).query(query).expect(200)).body,
    post: async (id, body, status = 200) =>
      (
        await auth(api.post("/api/path/" + id))
          .send(body)
          .expect(status)
      ).body,
    setPlan: async (data) => (await auth(api.put("/api/learning")).send(data).expect(200)).body.plan,
  };
}

test(
  "real database enforces branch access, graded gates, concurrent rewards, retries, and personalized starting lessons",
  { skip: !process.env.MONGO_URI_TEST },
  async (t) => {
    await connectTestDatabase();
    t.after(disconnectTestDatabase);
    const secret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = randomBytes(48).toString("hex");
    t.after(() => {
      if (secret) process.env.JWT_SECRET = secret;
      else delete process.env.JWT_SECRET;
    });
    await Promise.all([LearningPath.init(), MapPlan.init()]);
    const a = await student("scientific"),
      b = await student("scientific"),
      c = await student("sharia");
    const initial = await a.view();
    assert.equal(initial.xp, 0);
    assert.equal(lesson(initial, first).state, "available");
    assert.equal(lesson(initial, second).state, "available");
    assert.equal(await LearningPath.countDocuments(pathKey(a.user)), 0);
    for (const q of [...lesson(initial, first).questions, ...lesson(initial, first).practiceQuestions]) {
      for (const field of ["key", "correct", "answer", "solution", "explanation"])
        assert.ok(!Object.hasOwn(q, field));
    }
    assert.equal(lesson(await c.view({ owner: String(a.user._id), stream: "scientific" }), first), undefined);
    await c.post(first, { kind: "video", position: 5, stream: "scientific", owner: String(a.user._id) }, 404);
    await a.post("missing-lesson", { kind: "reading" }, 404);
    await a.post(second, { kind: "reading", passed: true }, 400);
    await a.post(first, { kind: "reading", score: 100 }, 400);
    await a.post(first, { kind: "quiz", answers: quizAnswers() }, 400);
    await a.post(first, { kind: "practice", answers: {} }, 400);
    await a.post(first, { kind: "practice", answers: { ...practiceAnswers("1-1"), extra: 0 } }, 400);

    const beat={kind:"board",code:"1-1-p1",index:0};
    await a.post(first,{...beat,index:72},400);
    await a.post(first,{...beat,code:"wrong"},400);
    await a.post(first,beat);
    await a.post(first,beat);
    assert.equal(lesson(await a.view(),first).board.parts[0].cursor,1);
    const practice = {
      kind: "practice",
      answers: practiceAnswers("1-1"),
      owner: String(b.user._id),
      xp: 900,
    };
    const repeated = await Promise.all([a.post(first, practice), a.post(first, practice)]);
    assert.equal(repeated[0].xp, repeated[1].xp);
    assert.ok(repeated[0].xp > 0 && repeated[0].xp < 900);
    await a.post(first, { kind: "quiz", answers: quizAnswers() }, 400);

    // Feed the real server clock logic synthetic heartbeats rather than sleeping
    // through the four-minute lesson in every database test.
    const evidence = {};
    for (let seconds = 0; seconds < videoAsset.duration; seconds += 5) {
      recordVideo(evidence, { position: seconds }, new Date(Date.now() - 300000 + seconds * 1000));
    }
    assert.ok(evidence.play.watched >= 0.9);
    await LearningPath.updateOne(pathKey(a.user), { $set: { ["nodes." + first + ".play"]: evidence.play } });
    assert.equal(lesson(await a.view(),first).board.completed,false);
    await a.post(first, {kind:"quiz",answers:quizAnswers()},400);
    await LearningPath.updateOne(pathKey(a.user),{$set:{["nodes."+first+".boards.1-1-p1.cursor"]:72}});
    await a.post(first,{...beat,index:72});
    assert.equal(lesson(await a.view(),first).board.completed,false);
    for (const [code,last] of [["1-1-p2",76],["1-1-p3",63],["1-1-p4",59]]) {
      assert.equal(lesson(await a.view(),first).board.completed,false);
      await LearningPath.updateOne(pathKey(a.user),{$set:{["nodes."+first+".boards."+code+".cursor"]:last}});
      await a.post(first,{...beat,code,index:last});
    }
    assert.equal(lesson(await a.view(),first).board.completed,true);
    const failed = await a.post(first, {
      kind: "quiz",
      answers: quizAnswers(false),
      score: 100,
      mastered: true,
      xp: 900,
    });
    assert.equal(failed.feedback.score, 0);
    assert.equal(failed.xp, repeated[0].xp);
    assert.equal(lesson(failed, first).state, "revision");
    assert.equal(lesson(failed, second).state, "available");
    const retry = { kind: "quiz", answers: quizAnswers(), attemptId: randomUUID() };
    const wins = await Promise.all([a.post(first, retry), a.post(first, retry)]);
    assert.equal(wins[0].xp, wins[1].xp);
    assert.equal((await LearningPath.findOne(pathKey(a.user)).lean()).nodes[first].attempts, 2);
    const report = await a.report();
    assert.equal(report.quizzes.length, 2);
    assert.equal(report.correct, 5);
    assert.equal(report.total, 10);
    assert.deepEqual(report.done, [first]);
    const saved = await a.view();
    assert.equal(saved.xp, wins[0].xp);
    assert.ok(saved.xp > failed.xp);
    assert.equal(lesson(saved, first).state, "mastered");
    assert.equal(lesson(saved, second).state, "available");
    assert.equal(saved.weekly.done, 1);
    assert.equal(new Set(saved.badges).size, saved.badges.length);
    assert.equal((await a.post(first, { ...retry, attemptId: randomUUID() })).xp, saved.xp);
    assert.equal(await LearningPath.countDocuments(pathKey(a.user)), 1);
    const other = await b.view({ owner: String(a.user._id) });
    assert.equal(other.xp, 0);
    assert.equal(lesson(other, second).state, "available");
    assert.equal(lesson(other, first).board.parts[0].cursor, 0);

    const plan = await b.setPlan({
      subjectId: "math",
      mode: "continue",
      unitId: "math-u1",
      lessonId: second,
      topicId: "math-u1-l2-t3",
      hour: "16:00",
      budgets: Array(7).fill(60),
    });
    assert.equal(plan.starts.math, second);
    const advanced = await b.view();
    assert.equal(advanced.xp, 0);
    assert.equal(lesson(advanced, first).earlier, true);
    assert.equal(lesson(advanced, first).state, "available");
    assert.equal(lesson(advanced, second).state, "available");
    assert.equal(lesson(advanced, third).state, "available");
    assert.equal(advanced.nextId, second);
    const fresh = await student("scientific");
    const before = await fresh.view();
    assert.ok(lesson(before, third).practiceQuestions.length);
    assert.equal(lesson(before, third).practice, false);
    await fresh.post(third, {kind:"quiz",answers:practiceAnswers("1-3")}, 400);
    await fresh.post(third, {kind:"practice",answers:practiceAnswers("1-3"),attemptId:randomUUID()});
    const after = await fresh.view();
    assert.equal(lesson(after, third).state,"in_progress");
    assert.equal(lesson(after, third).practice,true);
    assert.equal(lesson(after, first).state,"available");
    assert.equal(lesson(after, second).state,"available");
    assert.equal(after.nextId,first);
    const firstBook = await c.view();
    const bookLesson = firstBook.subjects[0].units[0].lessons[0];
    assert.equal(bookLesson.board, null);
    const reading = await c.post(bookLesson.id, { kind: "reading", score: 100, passed: true });
    assert.equal(reading.xp, 0);
    assert.equal(lesson(reading, bookLesson.id).reported, true);
    assert.notEqual(lesson(reading, bookLesson.id).state, "mastered");
  },
);
