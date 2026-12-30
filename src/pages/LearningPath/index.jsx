import {usePrefs} from "../../settings/provider";
import {Places,usePlace} from "./cursor";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarDays, RefreshCw, Star, Trophy } from "lucide-react";
import Sidebar from "../../components/layout/Sidebar";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../services/api";
import { streamLabel } from "../../../shared/academicStreams";
import { nameOf } from "../StudyPlan/course";
import { SubjectList, Trail, findLesson, subjectUrl, isDone } from "./Trail";
import Lesson from "./Lesson";
import { ReturnLink } from "./PathLinks";
import "./path.css";

function Milestones({ data }) {
  const { xp, weekly, badges } = data;
  return (
    <section className="lp-milestones" aria-label="إنجازاتي">
      <div>
        <span className="lp-medal">
          <Star size={23} />
        </span>
        <div>
          <strong>{xp} XP</strong>
          <small>نقاط الخبرة</small>
        </div>
      </div>
      {weekly && (
        <div className="lp-week">
          <span className="lp-medal">
            <Trophy size={23} />
          </span>
          <div>
            <strong>تحدّي الأسبوع</strong>
            <small>
              {weekly.done} من {weekly.target} دروس
            </small>
            <progress value={weekly.done} max={weekly.target} aria-label="تحدّي الأسبوع" />
          </div>
        </div>
      )}
      {!!badges?.length && (
        <details className="lp-badges">
          <summary>أوسمتي · {badges.length}</summary>
          <ul>
            {badges.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Progression({ auth }) {
  const {t,p}=usePrefs();
  const [params] = useSearchParams();
  const lessonId = params.get("lesson"),
    subjectId = params.get("subject");
  const [places,setPlaces]=useState({});
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [celebration, announce] = useState("");
  const top = useRef(null);
  const queue = useRef(Promise.resolve());
  const request = useCallback(
    (path, options) =>
      apiRequest(path, {
        ...options,
        headers: { Authorization: "Bearer " + auth.token },
      }),
    [auth.token],
  );

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    Promise.all([request("/path", {signal:controller.signal}),request("/selected-study/cursor",{signal:controller.signal}).catch(()=>({}))])
      .then((value) => {
        if (!controller.signal.aborted){setData(value[0]);setPlaces(value[1])}
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [request, attempt]);

  useEffect(() => {
    if (top.current && (!subjectId || lessonId)) top.current.scrollTop = 0;
    announce("");
  }, [lessonId, subjectId]);

  const subject = data?.subjects.find((s) => (subjectId ? s.id === subjectId : findLesson(s, lessonId)));
  const unit = subject?.units.find((u) => u.lessons.some((l) => l.id === lessonId));
  const lesson = unit?.lessons.find((l) => l.id === lessonId);

  usePlace(!!subject&&!lessonId);
  // Serialize heartbeats and grading so an older video response cannot roll back a passing score.
  function save(body) {
    const write = queue.current.then(async () => {
      const result = await request("/path/" + encodeURIComponent(lessonId), {
        method: "POST",
        body: JSON.stringify(body),
        keepalive: body.kind === "board",
      });
      setData(result);
      const updated = result.subjects.find((s) => s.id === subject.id);
      const after = findLesson(updated, lessonId);
      if (!isDone(lesson) && isDone(after)) {
        const completed = updated.units.find((u) => u.id === unit.id)?.lessons.every(isDone);
        const reward = result.xp - data.xp;
        announce(
          (completed ? "أتممت وحدة " + unit.name + "!" : "أتممت الدرس!") +
            (reward > 0 ? " كسبت " + reward + " نقطة خبرة." : ""),
        );
      }
      if (body.kind !== "board" || after?.board?.completed !== lesson.board?.completed || body.boundary) {
        window.dispatchEvent(new Event("nipras:plan-change"));window.dispatchEvent(new Event("nipras:learning"));
      }
      return result;
    });
    queue.current = write.catch(() => {});
    return write;
  }

  const unavailable = (subjectId && !subject) || (lessonId && !lesson);
  return (
    <main ref={top} className="lp-main" dir={p.locale==="ar"?"rtl":"ltr"}>
      <div className="lp-wrap">
        <nav className="lp-nav" aria-label="التنقل بين الدروس">
          {lesson && subject ? (
            <ReturnLink className="lp-return" to={subjectUrl(subject.id)} focus={lesson.id}>
              <ArrowRight size={18} /> العودة إلى مسار {nameOf(subject)}
            </ReturnLink>
          ) : subjectId || lessonId ? (
            <Link to="/lectures"><ArrowRight size={18} /> دروسي</Link>
          ) : (
            <span>الصف الثاني عشر · {streamLabel(auth.user.stream)}</span>
          )}
          {lesson&&<Link to="/lectures">جميع الدروس</Link>}
          {!params.has("plan")&&<Link to="/study-plan">
            <CalendarDays size={17} />
            خطتي
          </Link>}
        </nav>
        {!data ? (
          <div className="lp-empty">
            <h1>{t("دروسي|Lessons")}</h1>
            <p role="status">{error || "نحمّل مسارك الدراسي…"}</p>
            {error && (
              <button className="lp-btn" onClick={() => retry((n) => n + 1)}>
                <RefreshCw size={16} />
                حاول مجددًا
              </button>
            )}
          </div>
        ) : unavailable || !data.subjects.length ? (
          <div className="lp-empty">
            <h1>{unavailable ? "هذا المسار غير متاح لفرعك" : t("دروسي|Lessons")}</h1>
            <p>
              {unavailable
                ? "اختر من المواد المتاحة لك."
                : "لا يتوفر حتى الآن ترتيب موثّق لدروس هذا الفرع. يمكنك استخدام المعلّم الذكي."}
            </p>
            <Link className="lp-btn" to={unavailable ? "/lectures" : "/ai-tutor"}>
              {unavailable ? "دروسي" : "المعلّم الذكي"}
            </Link>
          </div>
        ) : (
          <>
            {!lesson && (
              <header className="lp-title">
                <div>
                  <h1>{subject ? nameOf(subject) : t("دروسي|Lessons")}</h1>
                  <p>
                    {subject
                      ? "اختر محطة لتبدأ، أو عُد إلى درس للمراجعة."
                      : "اختر مادة وتابع من حيث توقّفت، أو عدّل نقطة البداية من خطتك."}
                  </p>
                </div>
                <Milestones data={data} />
              </header>
            )}
            {lesson ? (
              <Places.Provider value={places}><Lesson key={lesson.id} {...{ lesson, unit, subject, request, save, celebration }} /></Places.Provider>
            ) : subject ? (
              <Trail owner={auth.user._id || auth.user.id} key={subject.id} subject={subject} nextId={data.nextId} />
            ) : (
              <SubjectList {...data} />
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function LearningPath() {
  const { auth } = useAuth();
  return (
    <div className="app-screen flex" dir="rtl">
      <Sidebar activeItem="lectures" />
      <Progression key={auth.token} auth={auth} />
    </div>
  );
}
