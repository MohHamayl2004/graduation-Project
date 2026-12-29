import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { PathLink, lessonUrl, subjectUrl } from "./PathLinks";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CirclePlay,
  Star,
  RotateCcw,
  Flag,
  ChevronDown,
} from "lucide-react";
import SubjectArt from "../StudyPlan/SubjectArt";
import { colors, nameOf } from "../StudyPlan/course";

const states = {
  available: ["لم يبدأ", CirclePlay],
  in_progress: ["قيد التقدّم", BookOpen],
  completed: ["مكتمل", Check],
  mastered: ["متقن", Star],
  revision: ["يحتاج إلى مراجعة", RotateCcw],
};
export const isDone = (l) => l?.state === "completed" || l?.state === "mastered";
export { lessonUrl, subjectUrl };
export const findLesson = (subject, id) => subject?.units.flatMap((u) => u.lessons).find((l) => l.id === id);

function overview(subject, nextId) {
  const lessons = subject.units.flatMap((u) => u.lessons);
  const completed = lessons.filter(isDone).length;
  const current =
    findLesson(subject, subject.nextId || nextId) ||
    lessons.find((l) => !isDone(l)) ||
    lessons[0];
  const unit = subject.units.find((u) => u.lessons.includes(current));
  const minutes = lessons
    .filter((l) => l.board && !l.board.completed)
    .reduce((n, l) => n + l.board.remaining, 0);
  return {
    current,
    unit,
    completed,
    minutes,
    remaining: lessons.length - completed,
    percent: Math.round((100 * completed) / lessons.length) || 0,
  };
}

function SubjectSummary({ subject, summary, expanded, tests }) {
  const { percent, unit, completed, remaining, current } = summary;
  return (
    <>
      <div className="lp-art">
        <SubjectArt id={subject.id} />
      </div>
      <div className="lp-subject-info">
        {expanded ? <small>محطّتك الحالية</small> : <h2>{nameOf(subject)}</h2>}
        {tests?<p>{tests.count||tests.bank?tests.count+" اختبارات · "+tests.bank+" سؤال وزاري":"سيتم إضافة الاختبارات قريبًا"}</p>:<p>{unit?.name}</p>}
        {summary.minutes > 0 && <small>شرح سبورة متبقٍّ · نحو {summary.minutes} د</small>}
        {expanded && <strong>{current?.label}</strong>}
        {(!tests||tests.count>0)&&<div className="lp-meter">
          <progress value={percent} max="100" aria-label="تقدّم المادة" />
          <b style={{whiteSpace:"nowrap"}}>{percent}٪</b>
        </div>}
        {tests?<small>{tests.count>0?"أنجزت "+tests.completed+" من "+tests.count+" اختبارات":tests.bank>0?"متاح للتدريب":""}</small>:<small>المكتمل {completed} · المتبقّي {remaining}</small>}
      </div>
    </>
  );
}

export function SubjectList({ subjects, nextId, tests }) {
  return (
    <section className="lp-grid" aria-label="المواد الدراسية">
      {subjects.map((subject) => {
        const stats=tests?.[subject.id];
        const summary = stats||overview(subject, nextId);
        return (
          <Link
            key={subject.id}
            data-testid={"path-subject-" + subject.id}
            className="lp-card"
            style={colors(subject.id)}
            to={stats?"/quizzes?subject="+encodeURIComponent(subject.id):subjectUrl(subject.id)}
          >
            <SubjectSummary subject={subject} summary={summary} tests={stats} />
            <span className="lp-enter">
              {stats?(stats.started?"تابع الحل":"استعرض الاختبارات"):summary.remaining ? "متابعة التعلّم" : "مراجعة المادة"} <ArrowLeft size={17} />
            </span>
          </Link>
        );
      })}
    </section>
  );
}

const offsets = [0, 46, 0, -46];
function Nodes({ unit, current }) {
  return (
    <ol className="lp-nodes">
      {unit.lessons.map((lesson, i) => {
        const [title, Icon] = states[lesson.state] || states.available;
        const x = offsets[i % 4],
          next = offsets[(i + 1) % 4];
        const label = lesson.reported ? "مكتمل · قراءة حسب إفادتك" : title;
        const content = (
          <>
            <span className="lp-node">
              <Icon size={26} />
            </span>
            <span className="lp-label">
              {lesson.label}
              <small>
                {label}
                {lesson.weak && lesson.state !== "revision" ? " · راجع المتطلّبات" : ""}
              </small>
            </span>
          </>
        );
        return (
          <li key={lesson.id} data-state={lesson.state} style={{ "--offset": x + "px" }}>
            {i < unit.lessons.length - 1 && (
              <svg aria-hidden="true" className="lp-line" viewBox="-60 0 120 100" preserveAspectRatio="none">
                <path
                  d={"M" + x + " 0 C" + x + " 60 " + next + " 40 " + next + " 100"}
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeDasharray={isDone(lesson) ? undefined : "4 10"}
                  strokeWidth="6"
                />
              </svg>
            )}
            <PathLink
              className="lp-stop"
              to={lessonUrl(lesson.id)}
              aria-current={current?.id === lesson.id ? "step" : undefined}
              data-testid={"path-lesson-" + lesson.id}
            >
              {content}
            </PathLink>
          </li>
        );
      })}
    </ol>
  );
}
export function Trail({ subject, nextId, owner }) {
  const summary = overview(subject, nextId);
  const location = useLocation();
  const key = "nipras.trail:" + owner + ":" + subject.id;
  const root = useRef(null);
  const [saved] = useState(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key));
      if (value?.entry === location.key) return value;
    } catch { /* Storage is optional. */ }
    return null;
  });
  const focus = new URLSearchParams(location.search).get("focus");
  const unit = subject.units.find(u => u.lessons.some(l => l.id === focus));
  const [open, setOpen] = useState(saved ? saved.unit : (unit || summary.unit)?.id);
  useLayoutEffect(() => {
    const node = root.current;
    node.closest(".lp-main").scrollTop = saved?.top || 0;
    if (!saved && focus) {
      const link = [...node.querySelectorAll("[data-testid]")].find(el => el.dataset.testid === "path-lesson-" + focus);
      link?.scrollIntoView({ block: "nearest" });
    }
  }, [saved, focus]);
  function remember(event) {
    if (!event.target.closest("a")) return;
    const top = root.current.closest(".lp-main").scrollTop;
    try { sessionStorage.setItem(key, JSON.stringify({ entry: location.key, unit: open, top })); } catch {}
  }
  return (
    <div ref={root} onClickCapture={remember} className="lp-layout" style={colors(subject.id)}>
      <aside className="lp-summary">
        <SubjectSummary {...{ subject, summary }} expanded />
        {summary.current && (
          <PathLink className="lp-btn" to={lessonUrl(summary.current.id)}>
            {summary.remaining ? "متابعة التعلّم" : "مراجعة الدروس"}
            <ArrowLeft size={17} />
          </PathLink>
        )}
        <p>تابع بالترتيب المقترح، أو اختر الدرس الذي تريد دراسته.</p>
        <Link to="/study-plan">تعديل نقطة البداية</Link>
      </aside>
      <section className="lp-units" aria-label="وحدات المادة">
        {subject.units.map((unit, index) => {
          const expanded = unit.id === open;
          return (
            <section className="lp-unit" key={unit.id}>
              <h2>
                <button aria-expanded={expanded} onClick={() => setOpen(expanded ? null : unit.id)}>
                  <span className="lp-flag">
                    <Flag size={22} />
                  </span>
                  <span>
                    <small>
                      الوحدة {index + 1} · {unit.lessons.filter(isDone).length} من {unit.lessons.length}
                    </small>
                    {unit.name}
                  </span>
                  <ChevronDown size={20} />
                </button>
              </h2>
              {expanded && <Nodes unit={unit} current={summary.current} />}
            </section>
          );
        })}
      </section>
    </div>
  );
}
