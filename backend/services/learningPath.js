import mongoose from "mongoose";
import { ApiError } from "../errors/ApiError.js";
import { unitLessons } from "./mathUnitCurriculum.js";
import { rateOfChangeQuiz } from "../../src/data/quizzes/rateOfChange.js";
import { bookId, curriculum } from "./learningMapPlan.js";
import { curriculumVersion } from "../../shared/learningMap.js";

// A single versioned record keeps reward grants and evidence atomic, including
// concurrent requests from multiple tabs. Lesson keys come from our catalogue.
const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, required: true },
    stream: { type: String, required: true },
    edition: { type: String, required: true },
    nodes: { type: Object, default: () => ({}) },
    grants: { type: Object, default: () => ({}) },
    xp: { type: Number, default: 0 },
    badges: [String],
  },
  { timestamps: true, optimisticConcurrency: true, minimize: false },
);
schema.index({ owner: 1, stream: 1, edition: 1 }, { unique: true });
export const LearningPath = mongoose.model("LearningPath", schema);
export const pathKey = (user) => ({ owner: user._id, stream: user.stream, edition: curriculumVersion });
const invalid = (message) => new ApiError(400, "PATH_INPUT", message);
const first = rateOfChangeQuiz.studyLessonId;
export const videoAsset = {
  url: "/videos/lesson-20261117.mp4",
  captions: "/videos/lesson-20261117.vtt",
  duration: 252.18,
};
export function criteria(subject, id, config = {}) {
  const rule = { ...config.default, ...config[subject], ...config[id] };
  const pass = Number(rule.pass),
    threshold = Number(rule.threshold);
  return {
    pass: pass > 0 && pass <= 100 ? pass : 70,
    threshold: threshold > 0 && threshold <= 1 ? threshold : 0.9,
  };
}
const banks = new Map(
  unitLessons.map((l) => {
    const practice = l.activities
      .filter((a) => a.kind === "choice")
      .map((a) => ({
        id: a.id,
        text: a.prompt,
        choices: a.options,
        key: a.correct,
        explanation: a.explanation,
      }));
    return [bookId(l.code), { practice, quiz: practice }];
  }),
);
banks.get(first).quiz = rateOfChangeQuiz.questions.slice(0, 5).map((q) => ({
  id: q.id,
  text: q.stem,
  choices: q.choices.map((c) => c.text),
  key: q.choices.findIndex((c) => c.key === q.answer),
  explanation: q.solution.join("، "),
}));
const publicItems = (items) => items.map(({ id, text, choices }) => ({ id, text, choices }));
const empty = { practice: [], quiz: [] };
export function cover(ranges, start, end) {
  const merged = [];
  for (const [a, b] of [...ranges, [start, end]].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}
export function recordVideo(node, input, now) {
  const { position, rate = 1, seeking = false } = input;
  if (
    !Number.isFinite(position) ||
    position < 0 ||
    position > videoAsset.duration + 1 ||
    !Number.isFinite(rate) ||
    rate < 0.25 ||
    rate > 2
  )
    throw invalid("موضع الفيديو أو سرعته غير صالح.");
  const resume = Math.min(videoAsset.duration, position);
  const prior = node.play;
  const elapsed = prior ? (now - prior.at) / 1000 : 0;
  const delta = resume - (prior?.resume || 0);
  let ranges = prior?.ranges || [];
  // No seek credit. A gap larger than a heartbeat window starts a new interval.
  if (!seeking && elapsed > 0 && elapsed <= 15 && delta > 0 && delta <= elapsed * prior.rate + 0.5) {
    ranges = cover(ranges, prior.resume, Math.min(resume, prior.resume + elapsed * prior.rate));
  }
  if (ranges.length > 1000) ranges = ranges.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, 1000);
  node.play = {
    at: +now,
    resume,
    rate,
    ranges,
    watched: ranges.reduce((sum, [a, b]) => sum + b - a, 0) / videoAsset.duration,
  };
}
function weekKey(date) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function pathView({ subjects, plan, assigned = [], record, activity = {}, rules = {}, now = new Date() }) {
  const { nodes = {}, grants = {}, xp = 0, badges = [] } = record || {};
  let nextId = null;
  const result = subjects.map(({ id, title, units, lessons }) => {
    const start = Math.max(
      0,
      lessons.findIndex((l) => l.id === plan?.starts?.[id]),
    );
    let locked = false,
      i = 0;
    const weak = plan?.configurations?.[id]?.placement?.weakLessonIds || [];
    return {
      id,
      title,
      units: units.map((unit) => ({
        ...unit,
        lessons: unit.lessons.map((l) => {
          const n = nodes[l.id] || {},
            bank = banks.get(l.id) || empty;
          const { pass, threshold } = criteria(id, l.id, rules);
          const video =
            l.id === first
              ? {
                  ...videoAsset,
                  resume: n.play?.resume || 0,
                  watched: n.play?.watched || 0,
                  threshold,
                  completed: (n.play?.watched || 0) >= threshold,
                }
              : null;
          const reported = !!(n.reported || (!l.path && plan?.reportedDone?.includes(l.id)));
          const completed = !!n.passed || reported;
          const earlier = i++ < start;
          const needs =
            !completed && (n.score != null || weak.includes(l.id) || plan?.mastery?.[l.id]?.level === "weak");
          const state = completed
            ? n.mastered
              ? "mastered"
              : "completed"
            : locked && !assigned.includes(l.id)
              ? "locked"
              : needs
                ? "revision"
                : n.play || n.practice
                  ? "in_progress"
                  : "available";
          if (!earlier && !completed && !locked) {
            locked = true;
            if (!nextId || (plan?.starts?.[id] && !plan.starts[nextId.split("-")[0]])) nextId = l.id;
          }
          return {
            ...l,
            state,
            weak: needs,
            earlier,
            reported,
            reading: reported,
            pass,
            video,
            score: n.score ?? null,
            readingReviews: n.readingReviews?.length || 0,
            practice: !!n.practice,
            questions: state === "locked" ? [] : publicItems(bank.quiz),
            practiceQuestions: state === "locked" ? [] : publicItems(bank.practice),
          };
        }),
      })),
    };
  });
  const week = weekKey(activity.date || now);
  const done = Object.values(grants).filter(
    (g) => g.kind === "pass" && weekKey(g.date || g.at) === week,
  ).length;
  for (const subject of result)
    subject.nextId =
      subject.units
        .flatMap((u) => u.lessons)
        .find((l) => !l.earlier && ["revision", "in_progress", "available"].includes(l.state))?.id || null;
  return {
    subjects: result,
    xp,
    badges,
    weekly: { done, target: 3 },
    nextId,
    record: {
      longest: activity.longest || 0,
      best: Math.max(0, ...Object.values(nodes).map((n) => n.score || 0)),
    },
  };
}

export function applyStep(ctx, id, input) {
  const { record, now } = ctx;
  const path = pathView(ctx);
  const unit = path.subjects.flatMap((s) => s.units).find((u) => u.lessons.some((l) => l.id === id));
  const lesson = unit?.lessons.find((l) => l.id === id);
  if (!lesson) throw new ApiError(404, "PATH_LESSON", "الدرس غير متاح لفرعك.");
  if (lesson.state === "locked") throw new ApiError(409, "PATH_LOCKED", "أكمل المتطلبات السابقة أولًا.");
  const node = record.nodes[id] || {};
  const { kind, answers } = input || {};
  const grant = (kind, points, key = id) => {
    const name = kind + "-" + key;
    if (record.grants[name]) return;
    record.grants[name] = { kind, at: +now, date: ctx.activity?.date, points };
    record.xp += points;
  };
  const badge = (name) => {
    if (!record.badges.includes(name)) record.badges.push(name);
  };
  let feedback;
  if (kind === "video" && lesson.video) recordVideo(node, input, now);
  else if (kind === "reading" && !lesson.questions.length) node.reported = true;
  else if (kind === "reviewReading" && !lesson.questions.length && lesson.reported) {
    if (typeof input.attemptId !== "string" || !/^[a-zA-Z0-9_-]{8,80}$/.test(input.attemptId)) throw invalid("محاولة غير صالحة.");
    node.readingReviews ??= [];
    if (!node.readingReviews.some(r=>r.id===input.attemptId))
      node.readingReviews.push({id:input.attemptId,at:+now});
  }
  else if (["practice", "quiz"].includes(kind) && lesson.questions.length) {
    if (kind === "quiz" && (!node.practice || (lesson.video && !lesson.video.completed)))
      throw invalid("أكمل المشاهدة والتدريب أولًا.");
    const { attemptId } = input;
    if (
      attemptId !== undefined &&
      !(typeof attemptId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(attemptId))
    )
      throw invalid("معرّف محاولة غير صالح.");
    const repeated = attemptId && node.history?.find((a) => a.attemptId === attemptId);
    if (repeated)
      return {
        ...path,
        feedback: {
          ...repeated.feedback,
          explanations: banks.get(id)[repeated.kind].map((q) => q.explanation),
        },
      };
    const items = banks.get(id)[kind];
    if (
      !answers ||
      typeof answers !== "object" ||
      Array.isArray(answers) ||
      Object.keys(answers).length !== items.length ||
      items.some((q) => !Number.isInteger(answers[q.id]) || !Object.hasOwn(q.choices, answers[q.id]))
    )
      throw invalid("أجب عن كل الأسئلة.");
    const correct = items.filter((q) => answers[q.id] === q.key).length;
    const score = Math.round((100 * correct) / items.length);
    feedback = { correct, total: items.length, score, explanations: items.map((q) => q.explanation) };
    node.history = [
      ...(node.history || []),
      { attemptId, kind, review: Boolean(node.passed || node.reported), at: +now, feedback: { correct, total: items.length, score } },
    ];
    if (kind === "practice") {
      node.practice = true;
      if (correct === items.length) grant("practice", 5);
    } else {
      node.firstScore ??= score;
      node.score = Math.max(node.score ?? 0, score);
      node.correct = (node.correct || 0) + correct;
      node.total = (node.total || 0) + items.length;
      node.attempts = (node.attempts || 0) + 1;
      node.last = { at: +now, score, answers: { ...answers } };
      if (score >= lesson.pass) {
        node.passed = true;
        grant("pass", 20);
        badge("أول نجاح");
        if (score > node.firstScore) {
          grant("growth", 5);
          badge("تقدّم بعد المحاولة");
        }
        if (score >= 85 && items.length >= 3) {
          node.mastered = true;
          grant("mastery", 10);
          badge("إتقان");
        }
        if (lesson.video?.completed) grant("video", 5);
        if (ctx.activity?.current >= 3) {
          badge("مثابرة");
          grant("streak", 10, "three");
        }
      }
    }
  } else throw invalid("هذا النشاط غير متاح.");
  record.nodes[id] = node;
  if (
    kind === "quiz" &&
    node.passed &&
    unit.lessons.every((l) => record.nodes[l.id]?.passed || record.nodes[l.id]?.reported || l.reported)
  ) {
    if (unit.lessons.some((l) => record.nodes[l.id]?.passed)) {
      grant("unit", 15, unit.id);
      badge("تحدّي الوحدة");
    }
  }
  const view = pathView(ctx);
  if (kind === "quiz" && node.passed && view.weekly.done >= view.weekly.target) {
    grant("challenge", 15, weekKey(ctx.activity?.date || now));
    badge("تحدّي الأسبوع");
  }
  return { ...view, xp: record.xp, badges: record.badges, feedback };
}
export function pathEvidence(nodes = {}) {
  const done = [],
    reported = [],
    weak = [];
  for (const [id, n] of Object.entries(nodes)) {
    if (n.passed) done.push(id);
    else if (n.reported) reported.push(id);
    else if (n.score != null) weak.push(id);
  }
  return { done, reported, weak };
}
export { curriculum };
