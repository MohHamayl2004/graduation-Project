import { distributeActivities, varkProfile } from "../../shared/studySchedule.js";
import { ApiError } from "../errors/ApiError.js";
import { unitLessons } from "./mathUnitCurriculum.js";
import { reviewedDefinitions } from "../data/unit1Definitions.js";
import { quizzes as quizFiles, rateOfChangeQuiz } from "../../src/data/quizzes/rateOfChange.js";
import { lessonBooks } from "../../shared/lessonBook.js";
import { lessonMastery } from "../../shared/lessonMastery.js";
import {
  curriculumVersion,
  subjectsFor,
  scheduleWeek,
  localDate,
  localClock,
  validBudget,
} from "../../shared/learningMap.js";

export const bookId = (code) => "math-u" + code.replace("-", "-l");
const unitCode = (lesson) => lesson.id.slice(6).replace("-l", "-");
const invalid = (message) => new ApiError(400, "INVALID_PLAN", message);
const isRecord = (value) => value && typeof value === "object" && !Array.isArray(value);

export function curriculum(stream) {
  const subjects = subjectsFor(stream);
  for (const subject of subjects) {
    for (const lesson of subject.lessons) {
      const topics = subject.id === "math" ? reviewedDefinitions[unitCode(lesson)] : null;
      lesson.topics = (topics || []).map(({ title }, i) => ({
        id: lesson.id + "-t" + (i + 1),
        label: title,
        path: "/math-unit/" + unitCode(lesson),
      }));
    }
  }
  return subjects;
}

function selected(subjects, subjectId, lessonId) {
  const subject = subjects.find((s) => s.id === subjectId);
  const index = subject?.lessons.findIndex((l) => l.id === lessonId);
  if (!subject || index < 0) throw invalid("المادة أو الدرس غير متاحين لفرعك.");
  return { subject, index, lesson: subject.lessons[index] };
}

// Only the scientific Unit 1 bank has reviewed keys aligned to this edition.
// Select prerequisite questions first, then fill with varied past exam tasks.
function bank(subject, index) {
  if (subject.id !== "math" || !index) return [];
  const prerequisites = new Set(subject.lessons.slice(0, index).map((l) => l.id));
  const questions = [];
  for (const lesson of unitLessons) {
    const lessonId = bookId(lesson.code);
    if (!prerequisites.has(lessonId)) continue;
    for (const activity of lesson.activities.filter((a) => a.kind === "choice")) {
      const choices = activity.options.map((label, i) => ({
        id: String((i + questions.length + 1) % activity.options.length),
        label,
      }));
      const key = choices[activity.correct].id;
      questions.push({
        lessonId,
        id: lesson.code + ":" + activity.id,
        prompt: activity.prompt,
        choices: choices.sort((a, b) => a.id.localeCompare(b.id)),
        key,
        explanation: activity.explanation,
      });
    }
  }
  const exams = rateOfChangeQuiz.questions.slice(0, 5).map((q) => ({
    lessonId: rateOfChangeQuiz.studyLessonId,
    id: "rate:" + q.id,
    prompt: q.stem,
    choices: q.choices.map((c) => ({ id: c.key, label: c.text })),
    key: q.answer,
    explanation: q.solution.join("، "),
  }));
  return [...questions.slice(-8), ...exams].slice(0, Math.max(6, Math.min(10, questions.length + 2)));
}

export function placementQuestions(subjects, subjectId, lessonId) {
  const { subject, index } = selected(subjects, subjectId, lessonId);
  return bank(subject, index).map(({ id, lessonId, prompt, choices }) => ({ id, lessonId, prompt, choices }));
}

function evaluate(questions, answers, lessonId, mode, previous) {
  if (answers == null) {
    if (previous?.status === "completed") return previous;
    return { status: mode === "zero" ? "not_required" : questions.length ? "skipped" : "unavailable" };
  }
  if (
    mode !== "continue" ||
    !questions.length ||
    !isRecord(answers) ||
    Object.keys(answers).length !== questions.length
  )
    throw invalid("أكمل أسئلة تحديد المستوى أو تخطّ الاختبار.");
  const results = questions.map((q) => {
    const choice = answers[q.id];
    if (!q.choices.some((c) => c.id === choice)) throw invalid("إجابة غير صالحة لاختبار المستوى.");
    return { id: q.id, lessonId: q.lessonId, choice, correct: q.key === choice };
  });
  const wrong = questions.filter((_, i) => !results[i].correct);
  const feedback = wrong.map(({ lessonId, explanation }) => ({ lessonId, explanation }));
  const correct = results.length - wrong.length;
  const weakLessonIds = correct / results.length >= 0.85 ? [] : [...new Set(wrong.map((q) => q.lessonId))];
  return {
    status: "completed",
    correct,
    total: results.length,
    weakLessonIds,
    feedback,
    results,
    recommendedLessonId: weakLessonIds[0] || lessonId,
  };
}

function configure(subjects, request, previous, now) {
  const { subjectId, mode, unitId, topicId = null, answers } = request;
  const { subject, index, lesson } = selected(subjects, subjectId, request.lessonId);
  if (
    !["zero", "continue"].includes(mode) ||
    unitId !== lesson.unitId ||
    (topicId !== null && !lesson.topics.some((t) => t.id === topicId)) ||
    (mode === "zero" && (index !== 0 || topicId !== null))
  )
    throw invalid("اختر وحدة ودرسًا وموضوعًا متوافقين مع نقطة البداية.");
  const same = previous?.lessonId === lesson.id && previous.mode === mode && previous.topicId === topicId;
  const placement = evaluate(bank(subject, index), answers, lesson.id, mode, same && previous.placement);
  return {
    subjectId,
    curriculumVersion,
    mode,
    unitId,
    lessonId: lesson.id,
    topicId,
    placement,
    selfReported: subject.lessons.slice(0, index).map((l) => l.id),
    createdAt: previous?.createdAt || now,
    updatedAt: now,
  };
}

// Upgrade an older starts-only document on read. Learning history stays separate.
export function hydrate(plan, subjects) {
  if (!plan) return null;
  const configurations = {};
  for (const s of subjects) {
    const lessonId = plan.starts?.[s.id];
    const index = s.lessons.findIndex((l) => l.id === lessonId);
    if (index < 0) continue;
    configurations[s.id] =
      plan.configurations?.[s.id] ||
      configure(
        subjects,
        {
          subjectId: s.id,
          mode: index === 0 ? "zero" : "continue",
          lessonId,
          unitId: s.lessons[index].unitId,
        },
        null,
        plan.createdAt,
      );
  }
  const current = { ...plan, configurations, reportedDone: plan.reportedDone || [] };
  // Older plans have no activity breakdown. Supply one without rewriting the saved plan.
  if (plan.sessions?.some(session => !session.activities)) {
    return { ...current, ...activityDistribution(current, current) };
  }
  return current;
}

const quizLessons = new Map(quizFiles.map((q) => [q.id, q.studyLessonId]));

// Count first answers per activity. A start selection and a book completion
// are never quiz answers. Older positional IDs only align for rate of change.
export function learningEvidence(subjects, books, quizzes, checks, placements = {}) {
  const lessons = new Set(subjects.flatMap((s) => s.lessons.map((l) => l.id)));
  const done = new Set();
  const responses = new Map();
  function add(id, key, answer) {
    if (!lessons.has(id) || typeof answer.correct !== "boolean") return;
    if (!responses.has(id)) responses.set(id, new Map());
    const items = responses.get(id);
    if (!items.has(key)) items.set(key, { correct: answer.correct, skill: answer.skill });
  }
  for (const b of books) {
    if (b.finishedAt && lessonBooks.some((l) => l.id === b.lessonId)) done.add(bookId(b.lessonId));
    const lesson = unitLessons.find((l) => b.lessonId === "unit-1:" + l.code);
    if (lesson && lesson.activities.every((a) => b.completedActivities?.includes(a.id)))
      done.add(bookId(lesson.code));
    for (const a of b.attempts || []) {
      const code =
        b.lessonId === "unit-1:assessment" ? a.activityId.split(":")[0] : b.lessonId.replace("unit-1:", "");
      add(bookId(code), code + ":" + a.activityId.split(":").at(-1), a);
    }
  }
  for (const q of [...quizzes].reverse()) {
    const prefix = q.quizId === rateOfChangeQuiz.id ? "rate" : q.quizId;
    for (const a of quizLessons.has(q.quizId) ? q.answers : [])
      add(quizLessons.get(q.quizId), prefix + ":" + a.questionId, a);
  }
  for (const c of checks) {
    if (c.lessonId === rateOfChangeQuiz.studyLessonId)
      for (const a of c.answers) add(c.lessonId, "video:" + a.checkpointId, a);
  }
  for (const p of Object.values(placements)) {
    for (const a of p.results || []) add(a.lessonId, a.id, a);
  }
  return {
    done: [...done].filter((id) => lessons.has(id)),
    mastery: Object.fromEntries(
      [...responses].map(([id, items]) => [id, lessonMastery([...items.values()])]),
    ),
  };
}

function tasks(subject, config, completed, mastery, targetGrade) {
  const start = subject.lessons.findIndex((l) => l.id === config.lessonId);
  const review = new Set(config.placement.weakLessonIds);
  const preceding = subject.lessons.slice(0, start);
  for (const l of preceding) {
    const result = mastery[l.id];
    if (result?.level === "weak" || (result?.level && result.share * 100 < targetGrade)) review.add(l.id);
  }
  const task = (lesson, kind) => {
    const { topics, ...fields } = lesson;
    const topic = topics.find((t) => t.id === config.topicId);
    return {
      ...fields,
      subjectId: subject.id,
      kind,
      ...(topic && { topicId: topic.id, topicLabel: topic.label, path: topic.path }),
    };
  };
  const queue = preceding.filter((l) => review.has(l.id)).map((l) => task(l, "revision"));
  const remaining = subject.lessons.slice(start);
  for (const lesson of remaining) {
    if (!completed.has(lesson.id)) queue.push(task(lesson, "study"));
    if (mastery[lesson.id]?.level === "weak") queue.push(task(lesson, "revision"));
  }
  if (config.placement.status !== "completed" && !review.size) {
    const previous = preceding.findLast((l) => !completed.has(l.id) && mastery[l.id]?.level !== "strong");
    if (previous) queue.splice(2, 0, task(previous, "revision"));
  }
  return queue;
}

// Keep a snapshot per subject so adding a course never retunes an earlier one.
export function activityDistribution(plan, previous, assessment, applyAll = false) {
  const activityProfiles = {};
  for (const id of Object.keys(plan.configurations)) {
    if (previous?.configurations?.[id] && !applyAll) {
      activityProfiles[id] = previous.activityProfiles?.[id] || null;
    } else {
      activityProfiles[id] = assessment?.completedAt
        ? { version: assessment.version, scores: assessment.scores } : null;
    }
  }
  const minutes = stamp => Number(stamp.slice(0, 2)) * 60 + Number(stamp.slice(3));
  const sessions = (plan.sessions || []).map(session => {
    const snapshot = activityProfiles[session.subjectId || session.id.split("-")[0]];
    const profile = varkProfile(snapshot?.scores);
    const activities = distributeActivities(minutes(session.end) - minutes(session.start), profile);
    return { ...session, activities };
  });
  return { activityProfiles, sessions };
}

export function buildPlan({
  stream,
  subjects,
  previous,
  request,
  books = [],
  quizzes = [],
  checks = [],
  path = {done:[],reported:[],weak:[]},
  activity,
  assessment,
  now = new Date(),
}) {
  if (!isRecord(request) || !subjects.length) throw invalid("لا تتوفر خطة لهذا الفرع.");
  if (request.curriculumVersion !== undefined && request.curriculumVersion !== curriculumVersion)
    throw invalid("تغيّرت نسخة المنهاج. حدّث الصفحة ثم أعد الاختيار.");
  const before = hydrate(previous, subjects);
  const configurations = { ...before?.configurations };
  const placements = { ...before?.placements };
  const reportedDone = new Set([...(before?.reportedDone||[]),...path.reported]);
  const budgets = request.budgets ?? before?.budgets;
  const hour = request.hour ?? before?.hour;
  const targetGrade = request.targetGrade === undefined ? (before?.targetGrade ?? null) : request.targetGrade;
  const examDate = request.examDate === undefined ? (before?.examDate ?? null) : request.examDate;
  if (!validBudget(budgets, hour)) throw invalid("اختر وقتًا يكفي لجلسة قبل منتصف الليل.");
  if (targetGrade !== null && (!Number.isInteger(targetGrade) || targetGrade < 1 || targetGrade > 100))
    throw invalid("العلامة المستهدفة من ١ إلى ١٠٠.");
  if (
    examDate !== null &&
    (typeof examDate !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(examDate) ||
      !Number.isFinite(Date.parse(examDate)) ||
      new Date(examDate).toISOString().slice(0, 10) !== examDate ||
      examDate < localDate(now))
  )
    throw invalid("تحقق من تاريخ الامتحان.");

  if (Object.hasOwn(request, "subjectId")) {
    if (request.starts !== undefined) throw invalid("حدّد بداية مادة واحدة.");
    const subject = subjects.find((s) => s.id === request.subjectId);
    if (!subject) throw invalid("المادة غير متاحة لهذا الفرع.");
    const first = subject.lessons[0];
    const start = request.mode === "zero" ? { unitId: first.unitId, lessonId: first.id } : {};
    const config = configure(subjects, { ...start, ...request }, configurations[subject.id], now);
    configurations[subject.id] = config;
    if (config.placement.status === "completed") {
      placements[config.lessonId] = { ...config.placement, updatedAt: config.updatedAt };
    }
  } else {
    if (["unitId", "lessonId", "topicId", "mode", "answers"].some((key) => Object.hasOwn(request, key)))
      throw invalid("حدّد المادة أولاً.");
    if (request.starts !== undefined) {
      if (!isRecord(request.starts) || !Object.keys(request.starts).length) throw invalid("اختر بداية مادة.");
      for (const [subjectId, lessonId] of Object.entries(request.starts)) {
        const { lesson, index } = selected(subjects, subjectId, lessonId);
        if (configurations[subjectId]?.lessonId !== lesson.id) {
          configurations[subjectId] = configure(
            subjects,
            {
              subjectId,
              lessonId,
              unitId: lesson.unitId,
              mode: index ? "continue" : "zero",
            },
            configurations[subjectId],
            now,
          );
        }
      }
    }
  }
  if (!Object.keys(configurations).length) throw invalid("أعدّ مادة واحدة على الأقل.");
  const { done, mastery } = learningEvidence(subjects, books, quizzes, checks, placements);
  const completed = new Set([...done, ...reportedDone,...path.done]);
  const queues = subjects
    .filter((s) => configurations[s.id])
    .map((s) => {
      const queue=tasks(s,configurations[s.id],completed,mastery,targetGrade);
      const weak=s.lessons.filter(l=>path.weak.includes(l.id));
      const reviews=weak.map(({topics,...lesson})=>({...lesson,subjectId:s.id,kind:"revision",path:"/lectures?lesson="+lesson.id}));
      return [...reviews,...queue.filter(task=>task.kind!=="revision"||!path.weak.includes(task.id))];
    });
  // After missed goals, lead with the shortest available revision. Never add minutes.
  if(activity?.days.slice(0,-1).some(d=>d.seconds>0&&!d.met)){
    queues.sort((a,b)=>Number(b[0]?.kind==="revision")-Number(a[0]?.kind==="revision"));
  }
  const sessions = scheduleWeek(queues, budgets, hour, localDate(now), localClock(now), examDate);
  if (examDate && !sessions.length && queues.some((q) => q.length))
    throw invalid("لا توجد جلسة متاحة قبل الامتحان. عدّل وقت الدراسة أو موعد الامتحان.");
  return {
    stream,
    curriculumVersion,
    configurations,
    budgets,
    hour,
    targetGrade,
    examDate,
    reportedDone: [...reportedDone],
    mastery,
    placements,
    ...activityDistribution({ configurations, sessions }, before, assessment),
    starts: Object.fromEntries(Object.entries(configurations).map(([id, c]) => [id, c.lessonId])),
  };
}
