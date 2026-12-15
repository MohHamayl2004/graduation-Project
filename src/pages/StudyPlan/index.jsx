import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen, CalendarDays, Check, Clock3, PencilLine } from "lucide-react";
import Sidebar from "../../components/layout/Sidebar";
import { useLearning } from "../../hooks/useLearning";
import { localDate, localClock } from "../../../shared/learningMap";
import { streamLabel } from "../../../shared/academicStreams";
import Arc from "./Arc";
import CourseDialog from "./CourseDialog";
import SubjectArt from "./SubjectArt";
import { bookUrl, colors, nameOf, progress } from "./course";
import "./courses.css";

function Subject({ subject, data, open }) {
  const { config, percent, next } = progress(subject, data);
  return (
    <button
      type="button"
      className="map-subject"
      style={colors(subject.id)}
      onClick={(e) => open(subject, config ? "view" : "edit", e)}
    >
      {config && (
        <span className="map-check">
          <Check size={14} />
          {percent}٪
        </span>
      )}
      <SubjectArt id={subject.id} />
      <strong>{nameOf(subject)}</strong>
      {config && (
        <>
          <small>{next?.label || "اكتملت الخطة"}</small>
          <progress value={percent} max="100" aria-label="تقدّم الدراسة" />
        </>
      )}
      <span className="map-action">
        {config ? "متابعة الدراسة" : "إعداد خطة المادة"}
        <ArrowLeft size={16} />
      </span>
    </button>
  );
}

function Sessions({ items, title }) {
  return (
    <section className="map-agenda">
      <h2>{title}</h2>
      {!items.length && <p>لا توجد جلسات مجدولة هنا.</p>}
      {items.map((s) => (
        <div key={[s.date, s.start, s.id].join("-")} className="map-session">
          <div>
            <b>
              {s.day} · {s.date.slice(5)}
            </b>
            <small>
              <Clock3 size={14} />
              <bdi>
                {s.start} – {s.end}
              </bdi>
            </small>
          </div>
          <div>
            <strong>
              {s.kind === "revision" && <em>مراجعة</em>} {s.label}
            </strong>
            <small>
              {s.subject.split(" · ")[0]} · {s.topicLabel || s.unit}
            </small>
          </div>
          {s.path ? (
            <Link to={s.path}>افتح الدرس</Link>
          ) : (
            <a href={bookUrl(s.subjectId || s.id.split("-")[0])} target="_blank" rel="noreferrer">
              فتح الكتاب
            </a>
          )}
        </div>
      ))}
    </section>
  );
}

function Plans({ configured, data, open }) {
  const { plan, done } = data;
  const today = localDate(),
    now = localClock();
  const upcoming = plan.sessions.filter(
    (s) =>
      (s.kind === "revision" || !done.includes(s.id)) &&
      (s.date > today || (s.date === today && s.end > now)),
  );
  return (
    <div className="map-plans">
      {data.activity && <p className="map-activity">درست اليوم {Math.floor(data.activity.today/60)} من {data.activity.goal} دقيقة · {Math.floor(data.activity.week/60)} دقيقة خلال ٧ أيام · <Link className="map-link" to="/lectures">تابع دروسك</Link></p>}
      <header>
        <h2>خطط موادي</h2>
        <button className="map-link" onClick={(e) => open(null, "schedule", e)}>
          <CalendarDays size={18} /> تنظيم وقت الأسبوع
        </button>
      </header>
      {configured.map((subject) => {
        const { next, percent, reported, verified, config } = progress(subject, data);
        return (
          <article className="map-row" key={subject.id} style={colors(subject.id)}>
            <span>
              <SubjectArt id={subject.id} />
            </span>
            <div>
              <h3>{nameOf(subject)}</h3>
              <small>{next ? next.unit + " · " + next.label : "اكتملت الدروس المخططة"}</small>
            </div>
            <div>
              <progress value={percent} max="100" aria-label="تقدّم الدراسة" /> {percent}٪
              <small>
                داخل نبراس {verified} · من كتابك {reported}
              </small>
              {config.selfReported.length > 0 && (
                <small>{config.selfReported.length} دروس سابقة حسب إفادتك</small>
              )}
            </div>
            <button
              className="map-link"
              data-testid={"edit-" + subject.id}
              onClick={(e) => open(subject, "edit", e)}
            >
              <PencilLine size={15} /> تعديل
            </button>
            <button className="map-primary" onClick={(e) => open(subject, "view", e)}>
              متابعة الدراسة <ArrowLeft size={16} />
            </button>
          </article>
        );
      })}
      <Sessions title="مهام اليوم" items={upcoming.filter((s) => s.date === today)} />
      <Sessions title="الجلسات والمراجعات القادمة" items={upcoming.filter((s) => s.date !== today)} />
      {!upcoming.length && (
        <button className="map-link" onClick={(e) => open(null, "schedule", e)}>
          إعداد أسبوع جديد
        </button>
      )}
    </div>
  );
}

function Builder(state) {
  const { data, user } = state;
  const { subjects, plan, coverage } = data;
  const [dialog, setDialog] = useState(null);
  function open(subject, initial, event) {
    const rect = event.currentTarget.getBoundingClientRect();
    setDialog({ subject, initial, origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } });
  }
  const configured = subjects.filter((s) => plan?.configurations?.[s.id]);
  return (
    <>
      <header className="map-intro">
        <span>
          الصف الثاني عشر <i /> {streamLabel(user.stream)}
        </span>
        <h1>خريطة دراستك</h1>
        {subjects.length > 0 && <p>اختر مادة وحدّد نقطة البداية، وسنرتّب دروسك في جدول واحد يناسب وقتك.</p>}
      </header>
      {subjects.length ? (
        <>
          <Arc
            items={subjects}
            paused={!!dialog}
            renderCard={(s) => <Subject subject={s} data={data} open={open} />}
          />
          <div className="map-count" data-testid="count" data-configured={configured.length} role="status">
            <span>
              {subjects.map((s) => (
                <i key={s.id} className={plan?.starts?.[s.id] ? "is-set" : ""} />
              ))}
            </span>
            أعددت {configured.length} من {subjects.length} مواد متاحة
          </div>
          {configured.length > 0 && <Plans configured={configured} data={data} open={open} />}
          <details className="map-coverage">
            <summary>تغطية المنهاج · كتب ٢٠٢٥</summary>
            <p>
              تغطية جزئية.{" "}
              {coverage.officialIds?.length > 0 &&
                "يسرد فهرس الوزارة " + coverage.officialIds.length + " كتب لهذا الفرع. "}
              تتوفر خطط لـ {subjects.length} كتب، منها {coverage.contentIds.length} بمحتوى تفاعلي داخل نبراس.
            </p>
            <p>
              تُجدول الفيزياء حسب الفصول والمطالعة لأول ست وحدات فقط. تحقّق من متطلبات فوجك في{" "}
              <a href="https://www.moe.edu.ps/class12/books" target="_blank" rel="noreferrer">
                فهرس الوزارة
              </a>
              .
            </p>
          </details>
        </>
      ) : (
        <section className="map-empty">
          <BookOpen size={40} />
          <h2>نحتاج إلى فهرس موثّق لفرعك</h2>
          <p>
            لم يتوفر بعد ترتيب معتمد لدروس هذا الفرع في نبراس. لذلك لا يمكن إعداد جدول أو اختبار مستوى لهذه
            المواد حاليًا.
          </p>
          <a href="https://www.moe.edu.ps/class12/books" target="_blank" rel="noreferrer">
            تصفّح كتب الوزارة
          </a>
        </section>
      )}
      {dialog && <CourseDialog {...state} {...dialog} close={() => setDialog(null)} />}
    </>
  );
}

export default function StudyPlan() {
  const state = useLearning();
  return (
    <div className="app-screen flex">
      <Sidebar activeItem="studyPlan" />
      <main className="course-map" dir="rtl">
        {state.data?.subjects ? (
          <Builder key={state.user._id || state.user.id} {...state} />
        ) : (
          <div className="map-intro">
            <h1>الخطة الدراسية</h1>
            <p role="status">
              {state.error || (state.data ? "حدّث خادم نبراس لعرض فهرس المواد." : "نحمّل خطتك…")}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
