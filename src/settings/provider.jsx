import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, Settings, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import { defaults, quietNow } from "../../shared/preferences";
import { localClock } from "../../shared/learningMap";
import i18n from "../i18n";
import "./settings.css";

const Context = createContext({ p: defaults, t: (s) => s?.split("|")[0], alerts: { items: [], unread: 0 } });
export const usePrefs = () => useContext(Context);
export function format(p, value, options = { dateStyle: "medium", timeStyle: "short" }) {
  return value
    ? new Intl.DateTimeFormat(p.locale === "ar" ? "ar-PS" : "en-GB", {
        timeZone: "Asia/Hebron",
        numberingSystem: p.numbers,
        hour12: p.clock === 12,
        ...options,
      }).format(new Date(value))
    : "—";
}
export function Provider({ children }) {
  const {
      auth: { token, user },
    } = useAuth(),
    location = useLocation();
  const student = user?.role === "student";
  const api = useCallback(
    (path = "", method = "GET", body) =>
      apiRequest("/settings" + path, {
        method,
        headers: { Authorization: "Bearer " + token },
        body: body && JSON.stringify(body),
      }),
    [token],
  );
  const [data, setData] = useState(null),
    [p, set] = useState(defaults),
    [error, fail] = useState(""),
    [saving, status] = useState(""),
    [retry, reload] = useState(0);
  const [manual, toggle] = useState(false),
    [skip, exclude] = useState("");
  const params = new URLSearchParams(location.search),
    active = params.get("plan") && params.get("plan") + ":" + params.get("session");
  const focus = manual || Boolean(p.auto && active && skip !== active);
  const t = (text) => text?.split("|")[p.locale === "en" ? 1 : 0] || text?.split("|")[0];
  useEffect(() => {
    if (!active) exclude("");
  }, [active]);
  useEffect(() => {
    if (!student) return;
    let ok = true;
    api()
      .then((d) => {
        if (ok) {
          setData(d);
          set(d.prefs);
          fail("");
        }
      })
      .catch((e) => {
        if (ok) fail(e.message);
      });
    return () => {
      ok = false;
    };
  }, [student, api, retry]);
  const queue = useRef(Promise.resolve()),
    saved = useRef(null),
    counter = useRef(0);
  function patch(part) {
    if (!data) return;
    const n = ++counter.current;
    saved.current ??= data.prefs;
    set((old) => ({ ...old, ...part }));
    status("saving");
    queue.current = queue.current.then(async () => {
      try {
        await api("", "PATCH", part);
        saved.current = { ...saved.current, ...part };
        if (n === counter.current) {
          set(saved.current);
          status("saved");
        }
      } catch {
        if (n === counter.current) set(saved.current);
        status("error");
      }
    });
  }
  useEffect(() => {
    const root = document.documentElement,
      mq = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => (root.dataset.theme = p.theme === "system" ? (mq.matches ? "dark" : "light") : p.theme);
    apply();
    mq.addEventListener("change", apply);
    root.lang = p.locale;
    root.dir = p.locale === "ar" ? "rtl" : "ltr";
    i18n.changeLanguage(p.locale);
    root.style.fontSize = { small: 90, medium: 100, large: 114 }[p.size] + "%";
    root.classList.toggle("ns-still", p.motion || (focus && p.still));
    root.classList.toggle("ns-contrast", p.contrast);
    root.classList.toggle("ns-minimal", focus && p.minimal);
    return () => mq.removeEventListener("change", apply);
  }, [p, focus]);
  const [alerts, show] = useState({ items: [], unread: 0 });
  const refresh = useCallback(() => api("/alerts").then(show), [api]);
  const paused = focus && p.snooze;
  useEffect(() => {
    if (!student || !data || paused) return;
    let last = 0,
      busy = false;
    const tick = async () => {
      if (document.hidden || busy || quietNow(p, localClock())) return;
      busy = true;
      try {
        if (Date.now() - last >= 59000) {
          last = Date.now();
          await api("/reminders", "POST").catch(() => {});
        }
        await refresh();
      } catch {
      } finally {
        busy = false;
      }
    };
    const start = setTimeout(tick, 500),
      timer = setInterval(tick, 30000);
    return () => {
      clearInterval(timer);
      clearTimeout(start);
    };
  }, [student, !!data, paused, p.quiet, p.from, p.to, api, refresh]);
  function setFocus(v) {
    toggle(v);
    exclude(v ? "" : active);
  }
  return (
    <Context.Provider
      value={{
        p,
        t,
        api,
        patch,
        data,
        setData,
        saving,
        focus,
        setFocus,
        alerts,
        refresh,
        error,
        retry: () => reload((v) => v + 1),
      }}
    >
      {student && !data && !error ? (
        <p role="status" className="p-6">
          جارٍ تحميل تفضيلاتك…
        </p>
      ) : (
        children
      )}
      {focus && (
        <button className="ns-exit" onClick={() => setFocus(false)}>
          <X size={17} />
          {t("خروج من التركيز|Exit focus")}
        </button>
      )}
    </Context.Provider>
  );
}
export function Alerts({ gear = false }) {
  const { api, t, p, alerts, refresh } = usePrefs(),
    [open, toggle] = useState(false),
    [error, fail] = useState("");
  const navigate = useNavigate();
  async function mark(id, url) {
    try {
      await api("/alerts/" + id, "POST");
      await refresh();
      if (url) {
        toggle(false);
        navigate(url);
      }
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <>
      <div className="ns-bell">
        <button
          aria-label={t("الإشعارات|Notifications")}
          aria-expanded={open}
          onClick={() => {
            toggle(!open);
            refresh().catch((e) => fail(e.message));
          }}
        >
          <Bell size={20} />
          {!!alerts.unread && <sup>{alerts.unread}</sup>}
        </button>
        {open && (
          <section>
            <button onClick={() => mark("all")}>{t("تعليم الكل كمقروء|Mark all read")}</button>
            {error}
            {!alerts.items.length && <p>{t("لا إشعارات حاليًا|No notifications")}</p>}
            {alerts.items.map((a) => (
              <button key={a._id} onClick={() => mark(a._id, a.url)}>
                {!a.read && "● "}
                {a.title}
                <small>{format(p, a.at)}</small>
              </button>
            ))}
            <Link to="/settings?section=alerts">{t("إعدادات الإشعارات|Notification settings")}</Link>
          </section>
        )}
      </div>
      {gear && (
        <Link aria-label={t("الإعدادات|Settings")} to="/settings">
          <Settings size={20} />
        </Link>
      )}
    </>
  );
}

export function useEffectSound() {
  const { p, focus } = usePrefs();
  return useCallback(
    (key) => {
      if (p.mute || !p[key] || (focus && p.silent) || !window.AudioContext) return;
      const ctx = new AudioContext(),
        osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.frequency.value = key === "correct" ? 590 : 820;
      gain.gain.value = 0.07;
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.19);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
      setTimeout(() => ctx.close(), 400);
    },
    [p, focus],
  );
}
