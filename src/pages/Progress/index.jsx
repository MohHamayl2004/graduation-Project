import { Link } from "react-router-dom";
import Sidebar from "../../components/layout/Sidebar";
import { accuracy, useLearning } from "../../hooks/useLearning";
import { subjectsFor, nextSession } from "../../../shared/learningMap";
import "../StudyPlan/map.css";

export function Report({ data, user }) {
  const { done, plan, correct, total, ungraded, chats, reviews, quizzes } = data;
  const next = nextSession(plan, done);
  const subjects = subjectsFor(user.stream);
  const lessons = subjects.flatMap((s) => s.lessons);
  const previous = subjects.reduce(
    (n, s) =>
      n +
      Math.max(
        0,
        s.lessons.findIndex((l) => l.id === plan?.starts[s.id]),
      ),
    0,
  );
  const title = (id) =>
    lessons.find((l) => l.id === id)?.label ||
    subjectsFor("scientific")[0].lessons.find((l) => l.id === id)?.label ||
    id;
  return (
    <div className="grid gap-5">
      <h1>متابعة التقدّم</h1>
      <section className="path-card">
        <h2>خطوتك التالية</h2>
        {next ? (
          <Link to={next.path || "/study-plan"}>
            {next.subject} · {next.label} · {next.day} {next.date} · {next.start} ←
          </Link>
        ) : (
          <Link to="/study-plan">{plan ? "راجع أسبوعك واعتمد جدولًا جديدًا" : "جهّز خطتك الدراسية"} ←</Link>
        )}
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="path-card">
          <h2>أنهيت {done.length} دروس</h2>
          {done.map((id) => (
            <p key={id}>✓ {title(id)}</p>
          ))}
          {!done.length && (
            <Link to="/lesson/1-1">جرّب درس متوسط التغير، ثم أكّد إتمام القراءة في نهايته.</Link>
          )}
          <p>{previous} دروس قبل بدايتك المصرّح بها. لا تُحسب إنجازًا.</p>
          <p>{chats} محادثات تتضمن أسئلتك للمعلّم، خارج التقييم.</p>
          {data.tutorLessons?.map((id) => (
            <small key={id}>سألت عن {title(id)}</small>
          ))}
        </section>
        <section className="path-card">
          <h2>دقة الإجابات · {accuracy(data)}</h2>
          <progress className="w-full accent-emerald-700" max={total || 1} value={correct} />
          <p>
            {correct} صحيحة من {total} مصحّحة · {ungraded} متروكة أو بلا تصحيح
          </p>
          <small>
            تشمل المحاولات المحفوظة في الكتب والفيديو والامتحانات. نقاط التحقق التفاعلية تحتسب الإجابة الأولى
            فقط.
          </small>
        </section>
        <section className="path-card">
          <h2>مقترحات المراجعة</h2>
          {reviews.length
            ? reviews.map((l) => (
                <p key={l.id}>
                  <Link to={l.path || "/study-plan"}>
                    {l.subject} · {l.label}
                  </Link>{" "}
                  — تكرر الخطأ مرتين على الأقل
                </p>
              ))
            : "لا توجد أخطاء متكررة مرتبطة بدروسك حتى الآن."}
        </section>
        <section className="path-card">
          <h2>الامتحانات · {quizzes.length} محاولات</h2>
          {!quizzes.length && <Link to="/quizzes">لم تسلّم امتحانًا بعد. ابدأ هنا ←</Link>}
          {quizzes.map((q) => (
            <p key={q._id}>
              {title(q.studyLessonId) || q.quizId} · {new Date(q.createdAt).toLocaleDateString("ar-PS")} ·{" "}
              {q.correct} من {q.total} ({Math.round((q.correct * 100) / q.total)}٪)
            </p>
          ))}
        </section>
      </div>
    </div>
  );
}
export default function Progress() {
  const state = useLearning();
  return (
    <div className="app-screen flex">
      <Sidebar activeItem="progress" />
      <main className="path-page">
        {state.data ? (
          <Report {...state} />
        ) : (
          <>
            <h1>متابعة التقدم</h1>
            {state.error || "نحمّل تقدّمك…"}
          </>
        )}
      </main>
    </div>
  );
}
