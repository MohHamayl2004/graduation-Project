import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Check, Flame, ShieldCheck, Timer, X, Bell } from "lucide-react";
import { subjectsFor } from "../../shared/learningMap";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import Focus from "./Focus";
import "./tools.css";

const weekday = new Intl.DateTimeFormat("ar-PS", { weekday: "short", timeZone: "UTC" });
const zones = [...new Set(["Asia/Hebron", "UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])])];
function Streak({ data, onSave }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await onSave({
        goal: Number(form.get("goal")),
        timezone: form.get("timezone"),
        reminder: form.get("reminder"),
        protection: form.has("protection"),
      });
      setMessage("حُفظت إعدادات الدراسة");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="study-streak">
      <section>
        <Flame
          size={44}
          fill="#fca54b"
          color="#d85817"
          className={data.current && [1, 3, 7, 14, 30, 60, 100].includes(data.current) ? "earned" : ""}
        />
        <div>
          <strong>{data.current} أيام متتالية</strong>
          <p>أطول سلسلة · {data.longest} أيام</p>
        </div>
      </section>
      <ol>
        {data.days.map((day) => (
          <li key={day.date} title={day.date + " · " + day.seconds + " ثانية"}>
            {weekday.format(new Date(day.date))}
            <b className={day.met ? "met" : ""}>
              {day.met ? (
                <Check size={17} aria-label="تحقق الهدف" />
              ) : data.protectedDates.includes(day.date) ? (
                <ShieldCheck size={16} aria-label="يوم محمي" />
              ) : (
                Number(day.date.slice(-2))
              )}
            </b>
          </li>
        ))}
      </ol>
      <strong>
        هدف اليوم · {Math.floor(data.today / 60)} من {data.goal} دقيقة
      </strong>
      <progress value={data.today} max={data.goal * 60} aria-label="تقدم اليوم" />
      <p>أكمل هدفك بالدراسة الفعلية كل يوم. لا يُحتسب فتح الصفحة أو تشغيل المؤقّت وحده.</p>
      <form onSubmit={save}>
        <label>
          الدقائق اليومية
          <input name="goal" type="number" min="1" max="180" defaultValue={data.goal} required />
        </label>
        <label>
          وقت التذكير
          <input name="reminder" type="time" defaultValue={data.reminder} />
        </label>
        <small>يظهر التذكير داخل نبراس أثناء فتح الموقع. امسح الوقت لإيقافه.</small>
        <label>
          المنطقة الزمنية
          <select name="timezone" defaultValue={data.timezone}>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label>
          <ShieldCheck size={18} /> حماية السلسلة
          <input type="checkbox" name="protection" defaultChecked={data.protection} />
        </label>
        <small>
          {data.protectionAvailable
            ? "لديك حماية ليوم واحد."
            : "كل سبعة أيام ناجحة تمنحك حماية ليوم فائت واحد دون احتسابه إنجازًا."}
        </small>
        <button disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ الإعدادات"}</button>
        <output>{message}</output>
      </form>
    </div>
  );
}

export const StudyContext = createContext(null);

export function StudyButtons({ compact = false, onOpen }) {
  const tools = useContext(StudyContext);
  if (!tools) return null;
  function open(name) {
    onOpen?.();
    tools.open(name);
  }
  return (
    <nav aria-label="أدوات الدراسة" className={compact ? "study-float" : "dashboard-study-tools"}>
      <button
        type="button"
        data-study-tool="streak"
        aria-label="سلسلة الدراسة"
        aria-haspopup="dialog"
        title="سلسلة الدراسة"
        onClick={() => open("streak")}
      >
        <Flame size={19} aria-hidden="true" />
        {!compact && <span>سلسلة الدراسة</span>}
        {tools.days != null && <b>{tools.days}</b>}
      </button>
      <button
        type="button"
        data-study-tool="focus"
        aria-label="وقت المراجعة"
        aria-haspopup="dialog"
        title="وقت المراجعة"
        onClick={() => open("focus")}
      >
        <Timer size={19} aria-hidden="true" />
        {!compact && <span>وقت المراجعة</span>}
      </button>
    </nav>
  );
}

function Tools({ token, stream, children }) {
  const { pathname, search } = useLocation();
  const [panel, setPanel] = useState(""),
    [activity, setActivity] = useState(null),
    [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const modal = useRef(null),
    lastNotice = useRef(""),
    request = useRef(0);
  const subjects = useMemo(() => subjectsFor(stream), [stream]);
  const refresh = useCallback(
    async (settings) => {
      const seq = ++request.current;
      try {
        const data = await apiRequest(settings ? "/activity/settings" : "/activity", {
          headers: { Authorization: "Bearer " + token },
          ...(settings && { method: "PUT", body: JSON.stringify(settings) }),
        });
        if (seq === request.current) {
          setActivity(data);
          setError("");
        }
      } catch (e) {
        if (settings) throw e;
        if (seq === request.current) setError(e.message);
      }
    },
    [token],
  );
  function open(name) {
    setPanel(name);
    refresh();
    modal.current.showModal();
  }
  useEffect(() => {
    const update = () => {
      if (!document.hidden) refresh();
    };
    update();
    window.addEventListener("nipras:learning", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("nipras:learning", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);

  useEffect(() => {
    if (!activity) return;
    const clock = new Intl.DateTimeFormat("sv-SE", {
      timeZone: activity.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    function tick() {
      if (document.hidden) return;
      const current = clock.format(new Date());
      if (!current.startsWith(activity.date)) {
        refresh();
        return;
      }
      const key = activity.date + activity.reminder;
      if (
        activity.reminder &&
        current.endsWith(activity.reminder) &&
        lastNotice.current !== key &&
        !activity.days.at(-1).met
      ) {
        lastNotice.current = key;
        setNotice("حان وقت الدراسة، أكمل هدفك اليومي.");
      }
    }
    tick();
    const id = setInterval(tick, 20000);
    return () => clearInterval(id);
  }, [activity, refresh]);
  // Record only interactions with a real lesson, never a page visit or timer tick.
  useEffect(() => {
    const match = pathname.match(/^\/(lesson|math-unit)\/(\d+)-(\d+)$/);
    const quiz = pathname === "/quizzes" && new URLSearchParams(search).get("quiz") === "rate-of-change";
    const lessonId = quiz
      ? "math-u1-l1"
      : match
        ? "math-u" + match[2] + "-l" + match[3]
        : ["/interactive", "/interactive/1-1-stickman", "/lesson-slides"].includes(pathname)
          ? "math-u1-l1"
          : null;
    if (!lessonId || !subjects.some((s) => s.lessons.some((l) => l.id === lessonId && l.path))) return;
    let seq = 0,
      last = 0;
    const sessionId = crypto.randomUUID();
    function mark(e) {
      if (
        !e.isTrusted ||
        document.hidden ||
        !document.hasFocus() ||
        Date.now() - last < 2500 ||
        !e.target.closest?.("main, .book-screen, .lesson-stage") ||
        e.target.closest("nav,aside,dialog,.nipras-companion")
      )
        return;
      if (
        e.type === "keydown" &&
        !["Enter", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", " "].includes(e.key)
      )
        return;
      last = Date.now();
      apiRequest("/activity/pulse", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({
          kind: quiz ? "quiz" : match?.[1] === "math-unit" ? "practice" : "book",
          lessonId,
          sessionId,
          seq: ++seq,
        }),
      })
        .then(setActivity)
        .catch(() => {});
    }
    const types = ["click", "keydown", "wheel", "touchend"];
    types.forEach((t) => document.addEventListener(t, mark, { passive: true }));
    return () => types.forEach((t) => document.removeEventListener(t, mark));
  }, [pathname, search, subjects, token]);
  return (
    <>
      <StudyContext.Provider value={{ days: activity?.current, open }}>
        {children}
        {pathname !== "/settings" && pathname !== "/dashboard" && <StudyButtons compact />}
      </StudyContext.Provider>
      {notice && (
        <button className="study-notice" onClick={() => setNotice("")}>
          <Bell size={16} />
          {notice}
          <X size={16} />
        </button>
      )}
      <dialog
        ref={modal}
        dir="rtl"
        className="study-tools"
        onClose={() => setPanel("")}
        onClick={(e) => {
          if (e.target === modal.current) modal.current.close();
        }}
        aria-labelledby="tools-title"
      >
        <div>
          <header>
            <h2 id="tools-title">{panel === "focus" ? "وقت المراجعة" : "سلسلة الدراسة"}</h2>
            <button aria-label="إغلاق" onClick={() => modal.current.close()}>
              <X size={20} />
            </button>
          </header>
          {error && <p role="alert">{error}</p>}
          {panel === "streak" &&
            (activity ? <Streak data={activity} onSave={refresh} /> : !error && <p>نحمّل نشاطك…</p>)}
          <div hidden={panel !== "focus"}>
            <Focus
              activity={activity}
              subjects={subjects}
              refresh={() => refresh()}
              open={panel === "focus"}
            />
          </div>
        </div>
      </dialog>
    </>
  );
}
export default function StudyTools({ children }) {
  const { auth } = useAuth();
  return auth.token && auth.user?.role !== "admin" ? (
    <Tools token={auth.token} key={auth.token} stream={auth.user?.stream}>
      {children}
    </Tools>
  ) : (
    children
  );
}
