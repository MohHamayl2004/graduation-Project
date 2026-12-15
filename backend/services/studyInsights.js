import MapPlan from "../models/MapPlan.js";
import LessonBookProgress from "../models/LessonBookProgress.js";
import QuizResult from "../models/QuizResult.js";
import LessonResult from "../models/LessonResult.js";
import { getActivity } from "./studyActivity.js";
import { curriculum, LearningPath, pathKey, pathView } from "./learningPath.js";
import { hydrate, learningEvidence } from "./learningMapPlan.js";

export const INSIGHT_MODEL = "nipras-study-progress";
const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/[\u064b-\u065fـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Only questions about the signed-in student's own learning record take this
// local route. Curriculum explanations continue through the existing RAG path.
export function isStudyQuestion(text) {
  const q = normalize(text);
  return /(?:^| )(?:تقدمي|انجازاتي|درجاتي|نتائجي|علاماتي|خطتي الدراسيه|سلسله دراستي|هدفي اليومي|وقت دراستي|نقاط ضعفي|عاداتي الدراسيه|مستواي الدراسي|سجل دراستي|وضعي الدراسي|درسي التالي|خطوتي التاليه|اين وصلت|وين وصلت|كم درست|كم درس (?:انهيت|اكملت)|كم دقيقه درست|ماذا (?:ادرس|اراجع)|شو (?:ادرس|اراجع)|بماذا تنصحني (?:ان )?(?:ادرس|اراجع)|ما (?:هو )?الدرس التالي|اي (?:درس|ماده) (?:ادرس|اراجع)|my (?:progress|scores|weaknesses|study plan|streak|next lesson)|what should i (?:study|review))(?: |$)/u.test(
    q,
  );
}

function recommendation(lesson, topic) {
  const name = lesson.label + (topic ? " · " + topic : "");
  if (lesson.video && !lesson.video.completed) {
    const resume = Math.floor(lesson.video.resume);
    const action =
      resume > 0 && resume < lesson.video.duration - 1
        ? "استأنف الفيديو عند الثانية " + resume
        : "شاهد الأجزاء المتبقية من الفيديو";
    return action + " في درس «" + name + "».";
  }
  if (!lesson.questions.length) return "اقرأ درس «" + name + "» من كتابك ثم سجّل قراءتك في «دروسي».";
  if (!lesson.practice) return "حلّ تدريب «" + name + "» في «دروسي» قبل الاختبار.";
  if (lesson.score != null && lesson.score < lesson.pass)
    return "راجع تدريب «" + name + "» ثم أعد الاختبار. درجة النجاح " + lesson.pass + "٪.";
  return "ابدأ اختبار «" + name + "» في «دروسي».";
}

export function renderStudyInsights({
  question,
  subjects,
  plan,
  record,
  activity,
  now,
  joined,
  reading = [],
}) {
  const view = pathView({ subjects, plan, record, activity, now });
  const q = normalize(question);
  const chosen = view.subjects.find((s) => q.includes(normalize(s.title.split(" · ")[0])));
  const scope = chosen ? [chosen] : view.subjects;
  const lessons = scope.flatMap((s) =>
    s.units.flatMap((u) => u.lessons.map((l) => ({ ...l, subjectId: s.id }))),
  );
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const weak = lessons.filter((l) => l.weak && l.state !== "locked");
  const active = lessons.find((l) => l.state === "in_progress" && !l.earlier);
  const next = active || byId.get(chosen ? chosen.nextId : view.nextId);
  const target = weak[0] || next;
  const title = (l) => l.subject.split(" · ")[0] + " · " + l.label;
  const result = [];
  if (target) {
    const config = plan?.configurations?.[target.subjectId];
    const topic = target.topics?.find((t) => t.id === config?.topicId);
    result.push(
      "أنصحك الآن بمادة " + target.subject.split(" · ")[0] + ". " + recommendation(target, topic?.label),
    );
  } else if (lessons.length) {
    result.push("لا يوجد درس جديد متاح بعد نقطة البداية. يمكنك مراجعة الدروس السابقة من «دروسي».");
  } else {
    result.push("لم تتوفر بعد خريطة دروس موثّقة لهذا الفرع. تابع من كتابك حتى تتوفر الخريطة.");
  }
  if (next && next !== target) result.push("بعد المراجعة تابع من «" + title(next) + "».");
  if (weak.length)
    result.push(
      "الدروس التي تحتاج إلى مراجعة حسب إجاباتك هي " + weak.slice(0, 3).map(title).join("، ") + ".",
    );
  const passed = lessons.filter((l) => !l.reported && ["completed", "mastered"].includes(l.state));
  const books = lessons.filter((l) => l.reported || reading.includes(l.id));
  if (passed.length)
    result.push("اجتزت " + passed.length + " من اختبارات المسار، منها «" + title(passed.at(-1)) + "».");
  if (books.length) result.push("سجّلت قراءة " + books.length + " من الدروس. القراءة وحدها لا تثبت الإتقان.");
  const assessed = lessons.filter((l) => l.score != null);
  const scored = assessed.find((l) => l.id === target?.id) || assessed.at(-1);
  if (scored) result.push("أفضل نتيجة لك في «" + scored.label + "» هي " + scored.score + "٪.");
  else {
    const grade = scope
      .map((s) => plan?.configurations?.[s.id]?.placement)
      .find((p) => p?.status === "completed");
    if (grade)
      result.push("أجبت بشكل صحيح عن " + grade.correct + " من " + grade.total + " في اختبار تحديد المستوى.");
    else {
      const prior = lessons.find((l) => plan?.mastery?.[l.id]?.answered);
      if (prior) {
        const mark = plan.mastery[prior.id];
        result.push(
          "في «" +
            prior.label +
            "» أجبت بشكل صحيح عن " +
            mark.correct +
            " من " +
            mark.answered +
            " من المحاولات الأولى.",
        );
      } else result.push("لا توجد بعد نتائج مصحّحة تكفي لتقييمك.");
    }
  }
  const dates = activity.days.filter((d) => !joined || d.date >= joined);
  const missed = dates.filter((d) => d.date < activity.date && !d.met);
  const activeDays = dates.filter((d) => d.seconds > 0).length;
  const remaining = Math.max(0, Math.ceil(activity.goal - activity.today / 60));
  result.push(
    "وقت الدراسة الموثّق اليوم " +
      Math.floor(activity.today / 60) +
      " دقيقة من هدف " +
      activity.goal +
      " دقيقة. خلال آخر سبعة أيام سجّلت نشاطًا في " +
      activeDays +
      " أيام. سلسلة الدراسة الحالية " +
      activity.current +
      " أيام.",
  );
  if (missed.length)
    result.push(
      "لم تسجّل ما يكفي لتحقيق الهدف في " +
        missed.length +
        " من الأيام السابقة." +
        (remaining ? " خصّص الآن " + Math.min(10, remaining) + " دقائق للمراجعة." : ""),
    );
  return result.join("\n");
}

export async function getStudyInsights(user, question, now = new Date()) {
  const owner = user._id;
  const [map, record, activity, books, quizzes, checks] = await Promise.all([
    MapPlan.findOne({ owner, stream: user.stream }).lean(),
    LearningPath.findOne(pathKey(user)).lean(),
    getActivity(user, now),
    LessonBookProgress.find({ owner }, "lessonId finishedAt completedActivities attempts").lean(),
    QuizResult.find({ owner }, "quizId answers").sort({ createdAt: -1 }).lean(),
    LessonResult.find({ owner }, "lessonId answers").lean(),
  ]);
  const subjects = curriculum(user.stream);
  const data = hydrate(map, subjects);
  const evidence = learningEvidence(subjects, books, quizzes, checks, data?.placements);
  const plan = { ...data, mastery: { ...data?.mastery, ...evidence.mastery } };
  const joined =
    user.createdAt &&
    new Intl.DateTimeFormat("sv-SE", { timeZone: activity.timezone }).format(user.createdAt);
  return renderStudyInsights({
    question,
    subjects,
    plan,
    record,
    activity,
    now,
    joined,
    reading: evidence.done,
  });
}
