import mongoose from "mongoose";
import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import QuizResult from "../models/QuizResult.js";
import AIChat from "../models/AIChat.js";
import LessonResult from "../models/LessonResult.js";
import LessonBookProgress from "../models/LessonBookProgress.js";
import { VideoAttempt } from "../models/VideoAssessment.js";
import { lessonBooks } from "../../shared/lessonBook.js";
import { subjectsFor, week } from "../../shared/learningMap.js";

const MapPlan = mongoose.model(
  "MapPlan",
  new mongoose.Schema(
    {
      owner: { type: mongoose.Schema.Types.ObjectId, unique: true, required: true },
      starts: Object,
      budgets: [Number],
      hour: String,
      sessions: [Object],
      stream: String,
    },
    { timestamps: true },
  ),
);
const router = Router();
const bookId = (code) => "math-u" + code.replace("-", "-l");
const finished = (books) =>
  books
    .filter((b) => b.finishedAt && lessonBooks.some((l) => l.id === b.lessonId))
    .map((b) => bookId(b.lessonId));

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
  "/",
  asyncHandler(async (req, res) => {
    const { stream, _id: owner } = req.user;
    const { starts, budgets, hour } = req.body;
    const subjects = subjectsFor(stream);
    if (
      !subjects.length ||
      !subjects.every((s) => s.lessons.some((l) => l.id === starts?.[s.id])) ||
      typeof hour !== "string"
    )
      throw new ApiError(400, "START", "حدّد بداية كل مادة");
    const done = finished(await LessonBookProgress.find({ owner }).lean());
    const sessions = week(subjects, starts, budgets, hour, done);
    if (!sessions.length) throw new ApiError(400, "TIME", "اختر وقتًا يكفي لجلسة قبل منتصف الليل");
    const data = {
      starts: Object.fromEntries(subjects.map((s) => [s.id, starts[s.id]])),
      stream,
      hour,
      budgets,
      sessions,
    };
    const plan = await MapPlan.findOneAndUpdate(
      { owner },
      { $set: data },
      { upsert: true, returnDocument: "after" },
    );
    res.json({ plan });
  }),
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const owner = req.user._id;
    const [plan, books, quizzes, checks, videos, chats, tutorLessons] = await Promise.all([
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
    const reviews = subjectsFor(req.user.stream)
      .flatMap((s) => s.lessons)
      .filter((l) => mistakes.get(l.id) >= 2);
    res.json({
      plan,
      done: finished(books),
      correct,
      total,
      ungraded,
      chats,
      reviews,
      tutorLessons,
      quizzes: quizzes.map(({ _id, quizId, studyLessonId, correct, total, createdAt }) => ({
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
