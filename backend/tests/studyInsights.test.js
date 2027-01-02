import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import express from "express";
import request from "supertest";
import { connectTestDatabase, disconnectTestDatabase } from "./helpers/testDatabase.js";
import { errorHandler } from "../middleware/errorMiddleware.js";
import { createTutorHandlers } from "../controllers/tutorController.js";
import { createTutorRouter } from "../routes/tutorRoutes.js";
import { LearningPath, pathKey, curriculum } from "../services/learningPath.js";
import { activitySummary } from "../services/studyActivity.js";
import { getStudyInsights, isStudyQuestion, renderStudyInsights } from "../services/studyInsights.js";
import MapPlan from "../models/MapPlan.js";
import User from "../models/User.js";
import { signToken } from "../services/tokenService.js";

const now = new Date("2026-04-02T10:00:00Z");
const subjects = curriculum("scientific");
const first = "math-u1-l1";
const second = "math-u1-l2";
const activity = activitySummary({}, now);
const answer = (options) =>
  renderStudyInsights({ question: "كيف تقدمي؟", subjects, now, activity, ...options });
test("student progress requests remain distinct from subject and unrelated questions", () => {
  for (const input of [
    "كيف تقدّمي؟",
    "ما نقاط ضعفي؟",
    "ماذا أدرس اليوم؟",
    "وين وصلت في الرياضيات؟",
    "Show my progress",
  ])
    assert.ok(isStudyQuestion(input), input);
  for (const input of ["اشرح متوسط التغير", "ما المقصود بالسلسلة الغذائية؟", "اذكر عواصم الدول الأوروبية"])
    assert.equal(isStudyQuestion(input), false);
});

test("the tutor recommends the actual next action and respects configured starts and diagnostic gaps", () => {
  const plan = {
    starts: { math: second },
    configurations: {
      math: { placement: { status: "completed", total: 6, correct: 3, weakLessonIds: [first] } },
    },
  };
  const diagnostic = answer({ plan });
  assert.match(diagnostic, /متوسط التغير/);
  assert.match(diagnostic, /بعد المراجعة/);
  assert.match(diagnostic, /3 من 6/);
  assert.doesNotMatch(diagnostic, /اجتزت/);
  const playing = answer({ record: { nodes: { [first]: { play: { watched: 0.3, resume: 54 } } } } });
  assert.match(playing, /شرح السبورة/);
  assert.doesNotMatch(playing,/الثانية 54/);
  const retry = answer({
    record: { nodes: { [first]: { boards: {"1-1-p1":{cursor:73},"1-1-p2":{cursor:77},"1-1-p3":{cursor:64},"1-1-p4":{cursor:60}}, practice: true, score: 40 } } },
  });
  assert.match(retry, /أعد الاختبار/);
  assert.match(retry, /40٪/);
  assert.doesNotMatch(retry, /اجتزت/);
  const passed = answer({ record: { nodes: { [first]: { passed: true, score: 80 } } } });
  assert.match(passed, /اجتزت 1/);
  assert.ok(passed.includes(subjects.find((s) => s.id === "math").lessons[1].label));
});

test("habits distinguish goals missed after signup, reported reading, and unavailable content", () => {
  const report = answer({
    joined: "2026-04-01",
    plan: { reportedDone: ["physics-u1-l1"] },
    question: "ما تقدمي في الفيزياء؟",
  });
  assert.match(report, /في 1 من الأيام السابقة/);
  assert.match(report, /القراءة وحدها/);
  assert.doesNotMatch(report, /اجتزت|متوسط التغير/);
  const empty = answer({ subjects: [], joined: activity.date });
  assert.match(empty, /لم تتوفر/);
  assert.doesNotMatch(empty, /الأيام السابقة/);
});

test(
  "real database tutor: per-owner study answers persist but never reach the remote model on follow-up",
  {
    skip: !process.env.MONGO_URI_TEST,
  },
  async (t) => {
    await connectTestDatabase();
    t.after(disconnectTestDatabase);
    const prev = process.env.JWT_SECRET;
    process.env.JWT_SECRET = randomBytes(32).toString("hex");
    t.after(() => {
      if (prev === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prev;
    });
    const user = await User.create({
      fullName: "Student",
      email: randomBytes(10).toString("hex") + "@example.com",
      passwordHash: "unused",
      stream: "scientific",
    });
    const other = { _id: new mongoose.Types.ObjectId(), stream: user.stream, createdAt: user.createdAt };
    await LearningPath.create({ ...pathKey(user), nodes: { [first]: { passed: true, score: 80 } } });
    await MapPlan.create({ owner: user._id, stream: user.stream, starts: { math: first } });
    assert.doesNotMatch(await getStudyInsights(other, "تقدمي"), /80٪|اجتزت/);
    const remote = [];
    const handlers = createTutorHandlers({
      config: () => ({ timeoutMs: 10000 }),
      openStream: async (input) => {
        remote.push(input);
        return [{ type: "done", answer: "درس", refused: false }];
      },
    });
    const app = express();
    app.use(express.json(), createTutorRouter({ handlers }), errorHandler);
    const token = "Bearer " + (await signToken(user._id));
    const api = request(app);
    const chat = await api.post("/chats").set("Authorization", token).send({}).expect(201);
    const route = "/chats/" + chat.body.chat.id;
    const post = (content) =>
      api
        .post(route + "/messages")
        .set("Authorization", token)
        .send({ content })
        .expect(200);
    const response = await post("ما هو الدرس التالي؟");
    assert.match(response.text, /80٪/);
    assert.equal(remote.length, 0);
    const saved = await api.get(route).set("Authorization", token).expect(200);
    assert.match(saved.body.chat.messages.at(-1).content, /اجتزت 1/);
    await post("اشرح متوسط التغير");
    assert.equal(remote.length, 1);
    assert.deepEqual(remote[0].history, []);
  },
);
