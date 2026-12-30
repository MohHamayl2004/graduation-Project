import {usePrefs} from "../../settings/provider";
import { Link } from "react-router-dom";
import SelectedReport from "./SelectedReport";
import Sidebar from "../../components/layout/Sidebar";
import { accuracy, useLearning } from "../../hooks/useLearning";
import { subjectsFor, nextSession } from "../../../shared/learningMap";
import "../StudyPlan/map.css";

export function Report({ data, user }) {
  const {t}=usePrefs();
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
      <h1>{t("متابعة التقدّم|Progress")}</h1>
      {user.stream==="scientific" && <SelectedReport/>}
      {data.activity && data.rewards && (
        <section className="path-card study-records" data-testid="study-records">
          <h2>{t("حصيلة الدراسة|Study summary")}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div>
              <strong>{data.activity.current} أيام</strong>
              <p>السلسلة الحالية · أفضلها {data.activity.longest}</p>
            </div>
            <div>
              <strong>
                {Math.floor(data.activity.today / 60)} / {data.activity.goal} د
              </strong>
              <p>نشاط اليوم · {Math.floor(data.activity.week / 60)} د في ٧ أيام</p>
            </div>
            <div>
              <strong>{data.rewards.xp} XP</strong>
              <p>
                {data.rewards.passed} دروس ناجحة · {data.rewards.badges.length} أوسمة
              </p>
            </div>
            <div>
              <strong>{data.rewards.best ? data.rewards.best + "٪" : "—"}</strong>
              <p>أفضل اختبار في المسار</p>
            </div>
          </div>
          <p>{data.rewards.badges.join(" · ")}</p>
          <Link to={data.rewards.weak.length ? "/lectures?lesson=" + data.rewards.weak[0] : "/lectures"}>
            {data.rewards.weak.length ? "راجع " + title(data.rewards.weak[0]) : "تابع مسارك"} ←
          </Link>
        </section>
      )}
      <section className="path-card">
        <h2>{t("خطوتك التالية|Next step")}</h2>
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
          {!done.length && <Link to="/lectures">اختر درسًا من مسارك وابدأ الدراسة.</Link>}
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
            تشمل المحاولات المحفوظة في الكتب والأنشطة والامتحانات. نقاط التحقق التفاعلية تحتسب الإجابة الأولى
            فقط.
          </small>
        </section>
        <section className="path-card">
          <h2>{t("مقترحات المراجعة|Suggested reviews")}</h2>
          {reviews.length
            ? reviews.map((l) => (
                <p key={l.id}>
                  <Link to={l.path || "/study-plan"}>
                    {l.subject} · {l.label}
                  </Link>{" "}
                  — راجع الإجابات التي تحتاج إلى تدريب
                </p>
              ))
            : "لا توجد أخطاء متكررة مرتبطة بدروسك حتى الآن."}
        </section>
        <section className="path-card">
          <h2>آخر المحاولات · {quizzes.length} محاولات</h2>
          {!quizzes.length && <Link to="/quizzes">جرّب اختبارًا من بنك الأسئلة ←</Link>}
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
