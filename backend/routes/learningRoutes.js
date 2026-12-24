import LearningAssessment from "../models/LearningAssessment.js";
import MapPlan from "../models/MapPlan.js";
import { LearningPath, pathKey, pathEvidence } from "../services/learningPath.js";
import { getActivity } from "../services/studyActivity.js";
import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import QuizResult from "../models/QuizResult.js";
import AIChat from "../models/AIChat.js";
import LessonResult from "../models/LessonResult.js";
import LessonBookProgress from "../models/LessonBookProgress.js";
import { VideoAttempt } from "../models/VideoAssessment.js";
import { lessonBooks } from "../../shared/lessonBook.js";
import { coverageFor } from "../../shared/learningMap.js";
import {
  bookId,
  buildPlan,
  activityDistribution,
  curriculum,
  hydrate,
  learningEvidence,
  placementQuestions,
} from "../services/learningMapPlan.js";

const router = Router();
const conflict = () => new ApiError(409, "PLAN_CHANGED", "تغيّرت الخطة. حدّث الصفحة ثم أعد المحاولة.");
const version = (plan) =>
  plan?.revision ? { revision: plan.revision } : { $or: [{ revision: 0 }, { revision: { $exists: false } }] };

router.get(
  "/placement",
  asyncHandler(async (req, res) => {
    const { subjectId, lessonId } = req.query;
    const questions = placementQuestions(curriculum(req.user.stream), subjectId, lessonId);
    res.json({ questions });
  }),
);

// A book-only checkoff is kept apart from server-graded progress. It cannot
// complete a digital lesson, assign mastery, or overwrite a concurrent edit.
router.put(
  "/log",
  asyncHandler(async (req, res) => {
    const { _id: owner, stream } = req.user;
    const lessonId = req.body?.lessonId;
    const subject = curriculum(stream).find((s) => s.lessons.some((l) => !l.path && l.id === lessonId));
    if (!subject) throw new ApiError(400, "BOOK_LESSON", "اختر درسًا من كتابك المقرر.");
    const existing = await MapPlan.findOne({ owner, stream }).lean();
    const index = subject.lessons.findIndex((l) => l.id === existing?.starts?.[subject.id]);
    if (index < 0 || !subject.lessons.slice(index).some((l) => l.id === lessonId))
      throw new ApiError(400, "BOOK_LESSON", "الدرس خارج خطتك الحالية.");
    const plan = await MapPlan.findOneAndUpdate(
      { owner, stream, ...version(existing) },
      {
        $addToSet: { reportedDone: lessonId },
        $pull: { sessions: { id: lessonId, kind: { $ne: "revision" } } },
        $inc: { revision: 1 },
      },
      { returnDocument: "after" },
    ).lean();
    if (!plan) throw conflict();
    res.json({ plan: hydrate(plan, curriculum(stream)) });
  }),
);

router.post(
  "/finish",
  asyncHandler(async (req, res) => {
    const book = lessonBooks.find((b) => b.id === req.body.code);
    const result =
      book &&
      (await LessonBookProgress.findOneAndUpdate(
        {
          owner: req.user._id,
          lessonId: book.id,
          $or: [{ lastPage: book.pageCount }, ...(book.id === "1-1" ? [{ bookLeaf: "review" }] : [])],
          finishedAt: null,
        },
        { $set: { finishedAt: new Date() } },
      ));
    if (
      !result &&
      (!book ||
        !(await LessonBookProgress.exists({
          owner: req.user._id,
          lessonId: book.id,
          finishedAt: { $ne: null },
        })))
    )
      throw new ApiError(400, "READ_FIRST", "أكمل القراءة حتى آخر صفحة وانتظر حفظها أولاً");
    res.json({ done: true });
  }),
);
router.put(
  "/preferences",
  asyncHandler(async (req, res) => {
    const { _id: owner, stream } = req.user;
    const [existing, assessment] = await Promise.all([
      MapPlan.findOne({ owner, stream }).lean(),
      LearningAssessment.findOne({ owner }).lean(),
    ]);
    if (!existing || req.body?.expectedRevision !== (existing.revision || 0)) throw conflict();
    if (!assessment?.completedAt) throw new ApiError(409, "NO_PREFERENCES", "لم تُحفظ تفضيلات مكتملة بعد.");
    const subjects = curriculum(stream);
    const updates = activityDistribution(hydrate(existing, subjects), existing, assessment, true);
    const plan = await MapPlan.findOneAndUpdate(
      { owner, stream, ...version(existing) },
      { $set: updates, $inc: { revision: 1 } },
      { returnDocument: "after", runValidators: true },
    ).lean();
    if (!plan) throw conflict();
    res.json({ plan: hydrate(plan, subjects) });
  }),
);

router.put(
  "/",
  asyncHandler(async (req, res) => {
    const { stream, _id: owner } = req.user;
    const [record, activity, existing, books, quizzes, checks, assessment] = await Promise.all([
      LearningPath.findOne(pathKey(req.user)).lean(),
      getActivity(req.user),
      MapPlan.findOne({ owner }).lean(),
      LessonBookProgress.find({ owner }).lean(),
      QuizResult.find({ owner }).sort({ createdAt: -1 }).lean(),
      LessonResult.find({ owner }).lean(),
      LearningAssessment.findOne({ owner }).lean(),
    ]);
    const previous = existing?.stream === stream ? existing : null;
    if (req.body?.expectedRevision !== undefined && req.body.expectedRevision !== (previous?.revision || 0))
      throw conflict();
    const data = buildPlan({
      stream,
      subjects: curriculum(stream),
      previous,
      request: req.body,
      books,
      quizzes,
      checks,
      path: pathEvidence(record?.nodes),
      activity,
      assessment,
    });
    const plan = await MapPlan.findOneAndUpdate(
      { owner, ...version(existing) },
      { $set: data, $inc: { revision: 1 } },
      { upsert: !existing, returnDocument: "after", runValidators: true },
    ).catch((error) => {
      if (error.code === 11000) throw conflict();
      throw error;
    });
    if (!plan) throw conflict();
    res.json({ plan });
  }),
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const owner = req.user._id;
    const [record, activity, plan, books, quizzes, checks, videos, chats, tutorLessons] = await Promise.all([
      LearningPath.findOne(pathKey(req.user)).lean(),
      getActivity(req.user),
      MapPlan.findOne({ owner, stream: req.user.stream }).lean(),
      LessonBookProgress.find({ owner }).lean(),
      QuizResult.find({ owner }).sort({ createdAt: -1 }).lean(),
      LessonResult.find({ owner }).lean(),
      VideoAttempt.find({ owner }).lean(),
      AIChat.countDocuments({ owner, "messages.role": "user", boardSource: null }),
      AIChat.distinct("messages.studyLessonId", { owner, boardSource: null }),
    ]);
    let correct = 0,
      total = 0,
      ungraded = 0;
    const mistakes = new Map();
    function count(answer, id) {
      if (typeof answer.correct !== "boolean" || answer.status === "skipped") {
        ungraded++;
        return;
      }
      total++;
      if (answer.correct) correct++;
      else if (id) mistakes.set(id, (mistakes.get(id) || 0) + 1);
    }
    for (const q of quizzes) for (const a of q.answers) count(a, q.studyLessonId);
    for (const c of checks) for (const a of c.answers) count(a, c.lessonId);
    for (const v of videos) for (const a of [...(v.history || []), v]) count(a);
    for (const b of books)
      for (const a of b.attempts) {
        const code =
          b.lessonId === "unit-1:assessment" ? a.activityId.split(":")[0] : b.lessonId.replace("unit-1:", "");
        count(a, bookId(code));
      }
    const subjects = curriculum(req.user.stream);
    const { done, mastery } = learningEvidence(subjects, books, quizzes, checks, plan?.placements);
    const path = pathEvidence(record?.nodes);
    if (plan) plan.reportedDone = [...new Set([...(plan.reportedDone || []), ...path.reported])];
    const attempts = [];
    for (const [studyLessonId, node] of Object.entries(record?.nodes || {})) {
      total += node.total || 0;
      correct += node.correct || 0;
      for (const [i, item] of (node.history || []).entries()) {
        if (item.kind === "quiz")
          attempts.push({
            _id: studyLessonId + "-" + i,
            studyLessonId,
            quizId: "path",
            correct: item.feedback.correct,
            total: item.feedback.total,
            createdAt: new Date(item.at),
          });
      }
    }
    const reviews = subjects
      .flatMap((s) => s.lessons)
      .filter((l) => path.weak.includes(l.id) || mistakes.get(l.id) >= 2 || mastery[l.id]?.level === "weak");
    res.json({
      plan: hydrate(plan, subjects),
      subjects,
      coverage: coverageFor(req.user.stream, subjects),
      mastery,
      done: [...new Set([...done, ...path.done])],
      activity,
      rewards: {
        xp: record?.xp || 0,
        badges: record?.badges || [],
        passed: path.done.length,
        weak: path.weak,
        best: Math.max(0, ...Object.values(record?.nodes || {}).map((n) => n.score || 0)),
      },
      correct,
      total,
      ungraded,
      chats,
      reviews,
      tutorLessons,
      quizzes: [...attempts, ...quizzes]
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(({ _id, quizId, studyLessonId, correct, total, createdAt }) => ({
          _id,
          quizId,
          studyLessonId,
          correct,
          total,
          createdAt,
        })),
    });
  }),
);
export default router;
