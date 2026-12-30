import {usePrefs} from "../settings/provider";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import "./focus.css";

const phases = { focus: "تركيز", short: "استراحة قصيرة", long: "استراحة طويلة" };
const periods = [
  ["today", "اليوم", "todaySubjects"],
  ["week", "٧ أيام", "subjects"],
  ["month", "٣٠ يومًا", "monthSubjects"],
];
const weekday = new Intl.DateTimeFormat("ar-PS", { weekday: "short", timeZone: "UTC" });

function duration(seconds) {
  if (seconds < 60) return Math.floor(seconds) + " ث";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + " د";
  return Math.floor(minutes / 60) + " س " + (minutes % 60) + " د";
}

function Analytics({ activity, subjects, refresh, token }) {
  const [period, setPeriod] = useState(1);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  if (!activity) return null;
  const { goal, days, today } = activity;
  const bySubject = Object.entries(activity[periods[period][2]] || {}).sort((a, b) => b[1] - a[1]);
  const peak = Math.max(goal * 60, ...days.map((day) => day.seconds));
  async function saveGoal(event) {
    event.preventDefault();
    const target = Number(new FormData(event.currentTarget).get("goal"));
    setSaving(true);
    setMessage("");
    try {
      await apiRequest("/activity/settings", {
        method: "PUT",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ goal: target }),
      });
      await refresh();
      setMessage("حُفظ هدف الدراسة.");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="np-focus-analytics">
      <h3>وقت الدراسة الموثّق</h3>
      <div className="np-focus-periods" role="group" aria-label="فترة الدراسة حسب المادة">
        {periods.map(([field, name], i) => (
          <button type="button" key={field} aria-pressed={period === i} onClick={() => setPeriod(i)}>
            {name}
            <strong>{duration(activity[field] || 0)}</strong>
          </button>
        ))}
      </div>
      {bySubject.length ? (
        <ul className="np-focus-breakdown">
          {bySubject.map(([id, seconds]) => (
            <li key={id}>
              <span>{subjects.find((s) => s.id === id)?.title || "مراجعة عامة"}</span>
              <strong>{duration(seconds)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p>لا توجد أنشطة موثّقة في هذه الفترة.</p>
      )}
      <h4>آخر سبعة أيام</h4>
      <div className="np-focus-week">
        {days.map(({ date, seconds, met }) => (
          <div key={date} title={date} data-met={met}>
            <span>{duration(seconds)}</span>
            <i aria-hidden="true" style={{ height: Math.max(2, (seconds * 52) / peak) }} />
            <span>{weekday.format(new Date(date + "T12:00:00Z"))}</span>
          </div>
        ))}
      </div>
      <details>
        <summary>
          هدف اليوم · {duration(today)} من {goal} دقيقة
        </summary>
        <form onSubmit={saveGoal}>
          <label>
            هدف الدراسة بالدقائق
            <input key={goal} required name="goal" type="number" min="1" max="180" defaultValue={goal} />
          </label>
          <button type="submit" disabled={saving}>
            حفظ الهدف
          </button>
        </form>
        <p role="status">{message}</p>
      </details>
    </section>
  );
}

// The server owns the timeline. The browser only renders the remaining time
// and asks for a fresh snapshot at a boundary, on tab changes or reconnection.
function FocusClock({ token, open, subjects }) {
  const [snapshot, setSnapshot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false);
  const channel = useRef(null);
  const audio = useRef(null);
  const {p,focus}=usePrefs(),muted=useRef();
  muted.current=p.mute||(focus&&p.silent);
  const { timer, offset } = snapshot || {};

  function unlockAudio() {
    if (!window.AudioContext) return;
    try {
      audio.current ??= new window.AudioContext();
      audio.current.resume().catch(() => {});
    } catch {
      /* The clock also shows the new phase when audio is blocked. */
    }
  }

  const sync = useCallback(
    async (command) => {
      if (command) setBusy(true);
      try {
        const start = Date.now();
        const response = await apiRequest("/focus", {
          headers: { Authorization: "Bearer " + token },
          ...(command && { method: "PUT", body: JSON.stringify(command) }),
        });
        if (!mounted.current) return;
        const { timer: next, now, advanced } = response;
        const skew = now - (start + Date.now()) / 2;
        setSnapshot((prev) =>
          prev && prev.timer.revision > next.revision ? prev : { timer: next, offset: skew },
        );
        setError("");
        if (command || advanced) channel.current?.postMessage("sync");
        const context = audio.current;
        if (!muted.current && advanced && next.settings.sound && context?.state === "running") {
          const tone = context.createOscillator(),
            gain = context.createGain();
          tone.frequency.value = 660;
          gain.gain.setValueAtTime(0.12, context.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.6);
          tone.connect(gain).connect(context.destination);
          tone.start();
          tone.stop(context.currentTime + 0.6);
        }
      } catch (e) {
        if (!mounted.current) return;
        if (command && e.status === 409) await sync();
        setError(e.message);
      } finally {
        if (mounted.current && command) setBusy(false);
      }
    },
    [token],
  );

  useEffect(() => {
    mounted.current = true;
    const read = () => {
      if (!document.hidden) sync();
    };
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("nipras-focus");
      channel.current.onmessage = () => sync();
    }
    window.addEventListener("online", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      mounted.current = false;
      channel.current?.close();
      audio.current?.close().catch(() => {});
      window.removeEventListener("online", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [sync]);

  const initialized = useRef(false);
  useEffect(() => {
    if (open || !initialized.current) sync();
    initialized.current = true;
  }, [sync, open]);
  useEffect(() => {
    if (timer?.status !== "running") return;
    const delay = Math.max(0, timer.endsAt - offset - Date.now()) + 120;
    const id = window.setTimeout(() => sync(), error ? Math.max(delay, 15000) : delay);
    return () => window.clearTimeout(id);
  }, [timer, offset, sync, error]);

  return (
    <>
      {error && (
        <div role="alert">
          {error}{" "}
          <button type="button" onClick={() => sync()}>
            تحديث
          </button>
        </div>
      )}
      {!timer && !error && <p role="status">جارٍ تحميل المؤقّت…</p>}
      {timer && (
        <ClockControls
          key={timer.revision}
          {...{ timer, offset, subjects, open, busy }}
          onAction={(action, settings) => {
            if (settings?.sound ?? timer.settings.sound) unlockAudio();
            sync({ action, revision: timer.revision, settings });
          }}
        />
      )}
    </>
  );
}

function ClockControls({ timer, offset, subjects, open, busy, onAction }) {
  const [settings, setSettings] = useState(timer.settings);
  const [now, setNow] = useState(Date.now);
  const { phase, status } = timer;
  const running = status === "running",
    ready = status === "ready";
  useEffect(() => {
    if (!running || !open) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running, open]);

  const total = settings[phase] * 60000;
  const remaining = ready
    ? total
    : running
      ? Math.max(0, Math.min(total, timer.endsAt - offset - now))
      : timer.remainingMs;
  const seconds = Math.ceil(remaining / 1000);
  const elapsed = timer.focusMs + (phase === "focus" ? total - remaining : 0);
  const update = (patch) => setSettings((s) => ({ ...s, ...patch }));
  const valid = Object.keys(phases).every(
    (k) => Number.isInteger(settings[k]) && settings[k] >= 1 && settings[k] <= 180,
  );
  return (
    <section className="np-focus-clock" aria-label="مؤقّت بومودورو">
      <h3>مؤقّت بومودورو</h3>
      <div className="np-focus-time">
        <div>
          <b role="status">
            {phases[phase]}
            {status === "paused" && " · متوقّف مؤقتًا"}
          </b>
          <small>جلسات مكتملة · {timer.completed}</small>
        </div>
        <strong dir="ltr" role="timer">
          {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}
        </strong>
      </div>
      <progress aria-label="الوقت المنقضي" value={Math.max(0, total - remaining)} max={total || 1} />
      <label>
        مادة المراجعة
        <select
          value={settings.subjectId}
          disabled={!ready || busy}
          onChange={(e) => update({ subjectId: e.target.value })}
        >
          <option value="">مراجعة عامة</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
      </label>
      {ready && (
        <div className="np-focus-presets">
          {[25, 50].map((focus) => (
            <button
              type="button"
              key={focus}
              disabled={busy}
              aria-pressed={settings.focus === focus}
              onClick={() => update({ focus })}
            >
              {focus} دقيقة
            </button>
          ))}
        </div>
      )}
      <div className="np-focus-controls">
        <button
          type="button"
          data-testid="focus-start"
          disabled={busy || !valid}
          onClick={() => (ready ? onAction("start", settings) : onAction(running ? "pause" : "resume"))}
        >
          {running ? <Pause /> : <Play />}
          {ready ? "ابدأ" : running ? "إيقاف مؤقت" : "استئناف"}
        </button>
        <button type="button" data-testid="focus-reset" disabled={busy} onClick={() => onAction("reset")}>
          <RotateCcw />
          إعادة
        </button>
        <button type="button" data-testid="focus-skip" disabled={busy} onClick={() => onAction("skip")}>
          <SkipForward />
          تخطّي
        </button>
      </div>
      {ready && (
        <details>
          <summary>
            <SlidersHorizontal /> تخصيص المؤقّت والتنبيه
          </summary>
          <div className="np-focus-inputs">
            {Object.entries(phases).map(([key, name]) => (
              <label key={key}>
                {name}
                <input
                  type="number"
                  required
                  min="1"
                  max="180"
                  value={settings[key] || ""}
                  onChange={(e) => update({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <p>المدّة بالدقائق. استراحة طويلة بعد كل أربع جلسات مكتملة.</p>
          <label>
            <input
              type="checkbox"
              checked={settings.auto}
              onChange={(e) => update({ auto: e.target.checked })}
            />
            انتقال تلقائي بين الجلسات
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.sound}
              onChange={(e) => update({ sound: e.target.checked })}
            />
            تنبيه صوتي عند انتهاء الوقت
          </label>
          {!valid && <p role="alert">اختر عددًا صحيحًا من ١ إلى ١٨٠ دقيقة.</p>}
          <button type="button" disabled={busy || !valid} onClick={() => onAction("configure", settings)}>
            حفظ إعدادات المؤقّت
          </button>
        </details>
      )}
      <p>وقت التركيز الكلّي · {duration(elapsed / 1000)}. يُحتسب هدفك من أنشطة التعلّم الموثّقة فقط.</p>
    </section>
  );
}

export default function Focus({ activity, subjects = [], refresh, open }) {
  const { auth } = useAuth();
  if (!auth.token) return null;
  return (
    <div className="np-focus" dir="rtl" key={auth.token}>
      <FocusClock token={auth.token} subjects={subjects} open={open} />
      <Analytics activity={activity} subjects={subjects} refresh={refresh} token={auth.token} />
    </div>
  );
}
