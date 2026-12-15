import { useState } from "react";
import { Link } from "react-router-dom";
import { Atom, BookOpen, Calculator, FlaskConical, MapPin } from "lucide-react";
import Sidebar from "../../components/layout/Sidebar";
import { useLearning } from "../../hooks/useLearning";
import { subjectsFor, week, days } from "../../../shared/learningMap";
import { streamLabel } from "../../../shared/academicStreams";
import "./map.css";

function Track({ subject, start, choose }) {
  const [unit, setUnit] = useState(() =>
    subject.units.find((u) => u.lessons.some((l) => l.id === start && start !== subject.lessons[0].id)),
  );
  const current = subject.lessons.find((l) => l.id === start);
  const Icon =
    { math: Calculator, artsMath: Calculator, physics: Atom, chemistry: FlaskConical }[subject.id] ||
    BookOpen;
  const earlier = (l) => current && subject.lessons.indexOf(l) < subject.lessons.indexOf(current);
  return (
    <article className="path-card">
      <h2>
        <Icon />
        {subject.title}
      </h2>
      <div className="path-options">
        <button
          aria-pressed={!!current && !unit}
          onClick={() => {
            setUnit(null);
            choose(subject.lessons[0].id);
          }}
        >
          أبدأ من الصفر
        </button>
        <button
          aria-pressed={!!unit}
          onClick={() => setUnit(subject.units.find((u) => u.id === current?.unitId) || subject.units[0])}
        >
          أكمّل من وين وصلت
        </button>
      </div>
      <div className="path-rail">
        {subject.units.map((u, i) => (
          <button
            key={u.id}
            aria-pressed={unit === u}
            onClick={() => setUnit(u)}
            className={current?.unitId === u.id ? "here" : earlier(u.lessons.at(-1)) ? "prior" : ""}
          >
            <b>{current?.unitId === u.id ? <MapPin size={20} /> : earlier(u.lessons.at(-1)) ? "✓" : i + 1}</b>
            {u.name}
            <small>
              {current?.unitId === u.id ? "البداية" : earlier(u.lessons.at(-1)) ? "سابق" : "قادمة"}
            </small>
          </button>
        ))}
      </div>
      {unit && (
        <label>
          أول درس في {unit.name}
          <select value={unit.id === current?.unitId ? start : ""} onChange={(e) => choose(e.target.value)}>
            <option value="" disabled>
              اختر درسًا
            </option>
            {unit.lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {earlier(l) ? "✓ سابق · " : ""}
                {l.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>{current ? "أبدأ من " + current.unit + " · " + current.label : "حدّد نقطة البداية"}</p>
      {current && earlier(subject.lessons[0]) && (
        <p className="text-green-800">
          ✓ {subject.lessons.indexOf(current)} دروس سابقة حسب تصريحك، خارج حساب الإنجاز
        </p>
      )}
    </article>
  );
}
function Builder({ data, save, user }) {
  const [subjects] = useState(() => subjectsFor(user.stream));
  const [starts, setStarts] = useState(data.plan?.starts || {});
  const [budgets, setBudgets] = useState(data.plan?.budgets || [60, 0, 60, 0, 60, 0, 0]);
  const [hour, setHour] = useState(data.plan?.hour || "16:00");
  const [dirty, setDirty] = useState(!data.plan),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const sessions = dirty ? week(subjects, starts, budgets, hour, data.done) : data.plan.sessions;
  const count = subjects.filter((s) => starts[s.id]).length;
  function change() {
    setDirty(true);
    setMessage("");
  }
  async function submit() {
    setBusy(true);
    try {
      await save({ starts, budgets, hour });
      setDirty(false);
      setMessage("✓ اعتُمدت خطتك");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>خريطة دراستك</h1>
      <p>
        {streamLabel(user.stream)} · أعددت {count} من {subjects.length} مواد متاحة
      </p>
      <p className="my-3 text-sm">
        تغطية جزئية من{" "}
        <a href="https://www.moe.edu.ps/class12/books" className="underline">
          كتب الوزارة ٢٠٢٥
        </a>
        . لم تُحسم متطلبات فوج ٢٠٢٦–٢٠٢٧ والاختيارات. استخدم كتاب فوجك للتأكد.
      </p>
      {!subjects.length ? (
        <p>لم نوثّق كتب هذا الفرع بعد.</p>
      ) : (
        <fieldset disabled={busy} className="path-layout">
          <div className="grid min-w-0 gap-5">
            <a className="lg:hidden" href="#preview">
              معاينة الأسبوع · {sessions.length} جلسات ↓
            </a>
            {subjects.map((s) => (
              <Track
                subject={s}
                key={s.id}
                start={starts[s.id]}
                choose={(id) => {
                  change();
                  setStarts({ ...starts, [s.id]: id });
                }}
              />
            ))}
          </div>
          <aside className="path-preview" id="preview">
            <section className="path-card">
              <h2>وقتك هذا الأسبوع</h2>
              <label>
                وقت البداية بتوقيت فلسطين
                <input
                  type="time"
                  value={hour}
                  onChange={(e) => {
                    change();
                    setHour(e.target.value);
                  }}
                />
              </label>
              <div className="grid grid-cols-2 gap-2 my-4">
                {days.map((day, i) => (
                  <label key={day}>
                    {day}
                    <select
                      value={budgets[i]}
                      onChange={(e) => {
                        change();
                        setBudgets(budgets.map((n, j) => (i === j ? Number(e.target.value) : n)));
                      }}
                    >
                      {Array.from({ length: 13 }, (_, k) => (
                        <option key={k} value={30 * k}>
                          {k ? k * 30 + " د" : "راحة"}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p>٣٠ دقيقة تقديرية لكل درس. تُستبعد الدروس المنجزة من الجدول الجديد.</p>
              <button
                className="path-save"
                disabled={count !== subjects.length || !sessions.length || !dirty}
                onClick={submit}
              >
                {busy ? "حفظ…" : "اعتمد خطتي"}
              </button>
              <p role="status">{message}</p>
              {!dirty && <button onClick={change}>إعداد أسبوع جديد</button>}
              <details open>
                <summary>
                  {dirty ? "معاينة الأسبوع" : "الأسبوع المعتمد"} · {sessions.length} جلسات
                </summary>
                {!sessions.length && <p>اختر بداية ومهلة ٣٠ دقيقة على الأقل تنتهي قبل منتصف الليل.</p>}
                {sessions.map((s) => (
                  <div key={s.id} className="path-session">
                    <small>
                      {s.day} {s.date} ·{" "}
                      <bdi>
                        {s.start} – {s.end}
                      </bdi>
                    </small>
                    <strong>
                      {s.subject} · {s.label}
                    </strong>
                    <span>{s.unit}</span>
                    {data.done.includes(s.id) ? (
                      "✓ أنجزته"
                    ) : s.path ? (
                      <Link to={s.path}>افتح الدرس ←</Link>
                    ) : (
                      "من كتابك"
                    )}
                  </div>
                ))}
              </details>
            </section>
          </aside>
        </fieldset>
      )}
    </>
  );
}
export default function StudyPlan() {
  const state = useLearning();
  return (
    <div className="app-screen flex">
      <Sidebar activeItem="studyPlan" />
      <main className="path-page">
        <div>
          {state.data ? (
            <Builder {...state} />
          ) : (
            <>
              <h1>الخطة الدراسية</h1>
              {state.error || "نحمّل خطتك…"}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
