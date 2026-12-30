import { useTutorCompanion } from "../companion/TutorCompanionContext";
import { StudyContext } from "../gamification/StudyTools";
import { useContext, useState, useEffect, useRef } from "react";
import { Link, useSearchParams, Navigate } from "react-router-dom";
import {
  ArrowRight,
  UserRound,
  CreditCard,
  ShieldCheck,
  Palette,
  BookOpen,
  AudioLines,
  GraduationCap,
  Bell,
  Volume2,
  Focus,
  LifeBuoy,
  CircleHelp,
  Search,
  ChevronLeft,
  LogOut,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { fields, sections, defaults } from "../../shared/preferences";
import { streamLabel } from "../../shared/academicStreams";
import { tierLabel } from "../../shared/subscriptions";
import { version } from "../../package.json";
import { usePrefs, format } from "../settings/provider";
import Support from "../settings/Support";
import { Account, Security, logoutAll } from "../settings/Account";
import Subscription from "./Subscription";
import Preferences from "./StudyPlan/Preferences";
const icons = [
  UserRound,
  CreditCard,
  ShieldCheck,
  Palette,
  BookOpen,
  AudioLines,
  GraduationCap,
  Bell,
  Volume2,
  Focus,
  LifeBuoy,
  CircleHelp,
];
const info = {
  appearance:
    "عاين المظهر مباشرة. لغة المناهج والمساعدين مستقلة.|Preview changes instantly. Course content and assistants keep their language.",
  study:
    "للخطط الجديدة فقط. الكثافة تقترح سؤالًا وزاريًا واحدًا أو ٣ أو ٥ عند توفرها. يمكنك تعديل الاختيارات في الخطة.|For new plans. Intensity suggests 1, 3 or 5 past questions where available. You can adjust the plan.",
  voice:
    "يُرسل سؤالك وسياق الدراسة اللازم إلى Gemini عند الاستخدام. الكتم يوقف التشغيل فقط.|Your question and relevant study context go to Gemini when used. Muting stops playback only.",
  tutor:
    "إخفاء المصادر لا يغيّر الاسترجاع. عند تعطيل الحفظ تبقى المحادثات الجديدة في الذاكرة لساعة من آخر سؤال أو حتى الخروج، ولا تظهر في السجل.|Hidden sources still inform answers. With history off, new chats stay in memory for up to an hour after the last question or until logout.",
  alerts:
    "تنبيهات داخل الموقع أثناء فتحه، بتوقيت فلسطين.|In-app reminders while the site is open, Palestine time.",
  media: "صوت السبورة مستقل عن مساعد نبراس.|Board audio is independent of the voice assistant.",
  focus: "تغييرات مؤقتة تنتهي عند الخروج من التركيز.|Changes last only while focusing.",
};
const labels = (str, t) => t(str)?.split(/،|,/);
function Field({ name, spec }) {
  const { p, t, patch } = usePrefs(),
    v = p[name],
    [title, values, names] = spec;
  const save = (value) => patch({ [name]: value });
  const options = labels(names, t);
  return (
    <div id={"ns-" + name} className="ns-row">
      <span>{t(title)}</span>
      {name === "theme" ? (
        <div className="ns-actions">
          {values.map((item, i) => (
            <button key={item} aria-pressed={v === item} className="ns-swatch" onClick={() => save(item)}>
              <i data-mode={item} />
              {options[i]}
            </button>
          ))}
        </div>
      ) : Array.isArray(values) ? (
        <select aria-label={t(title)} value={v} onChange={(e) => save(values[e.target.selectedIndex])}>
          {values.map((item, i) => (
            <option key={item} value={item}>
              {options?.[i] || item}
            </option>
          ))}
        </select>
      ) : values === "days" ? (
        <div className="ns-actions">
          {Array.from({ length: 7 }, (_, i) => (p.week + i) % 7).map((day) => (
            <button
              key={day}
              className={v.includes(day) ? "ns-primary" : "ns-soft"}
              aria-pressed={v.includes(day)}
              disabled={v.length === 1 && v.includes(day)}
              onClick={() => save(v.includes(day) ? v.filter((d) => d !== day) : [...v, day])}
            >
              {format(p, new Date(Date.UTC(2024, 0, 7 + day)), { weekday: "short" })}
            </button>
          ))}
        </div>
      ) : typeof v === "boolean" ? (
        <button
          className="ns-toggle"
          role="switch"
          aria-checked={v}
          aria-label={t(title)}
          onClick={() => save(!v)}
        >
          <i />
        </button>
      ) : typeof v === "number" ? (
        <label>
          <input
            aria-label={t(title)}
            type="range"
            min="0"
            max="1"
            step=".05"
            value={v}
            onChange={(e) => save(+e.target.value)}
          />{" "}
          {Math.round(v * 100)}%
        </label>
      ) : (
        <div className="ns-actions">
          {name === "start" &&
            ["08:00", "12:00", "17:00"].map((x, i) => (
              <button key={x} className="ns-soft" onClick={() => save(x)}>
                {labels("صباحًا،ظهرًا،مساءً|Morning,Noon,Evening", t)[i]}
              </button>
            ))}
          <input
            aria-label={t(title)}
            type="time"
            value={v}
            onChange={(e) => e.target.value && save(e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
function Voice() {
  const { data, p, t } = usePrefs(),
    [mic, set] = useState("—");
  useEffect(() => {
    let permission,
      ok = true;
    navigator.permissions
      ?.query({ name: "microphone" })
      .then((r) => {
        if (!ok) return;
        permission = r;
        r.onchange = () => set(r.state);
        set(r.state);
      })
      .catch(() => {});
    return () => {
      ok = false;
      if (permission) permission.onchange = null;
    };
  }, []);
  return (
    <div className="ns-card ns-stack">
      <p>
        {t("الميكروفون|Microphone")} · {mic} ·{" "}
        {t("يمكنك السماح به من إعدادات الموقع في المتصفح.|Allow it from site permissions in your browser.")}
      </p>
      {!data.enabled ? (
        <p>{t("المساعد غير متاح حاليًا|Assistant unavailable")}</p>
      ) : (
        <button
          className="ns-primary"
          disabled={!p.sound || !p.volume}
          onClick={() => window.dispatchEvent(new Event("ns-test"))}
        >
          {t("جرّب الصوت|Test voice")}
        </button>
      )}
      <button
        className="ns-soft"
        onClick={() =>
          confirm(t("حذف محادثة المساعد من هذه الجلسة؟|Clear voice conversation from this session?")) &&
          window.dispatchEvent(new Event("ns-clear"))
        }
      >
        {t("مسح محادثة المساعد الحالية|Clear voice session")}
      </button>
    </div>
  );
}
const guides = [
  [
    "كيف أبدأ خطة؟|How do I plan?",
    "من الخطة الدراسية حدّد الدروس والأيام والوقت، راجع التوزيع ثم احفظ.|Select lessons and time in Study plan, review the schedule and save.",
  ],
  [
    "شرح السبورة|Whiteboard",
    "افتح درسًا يتوفر فيه الشرح واضغط تابع الشرح. يمكنك إيقاف الصوت والرجوع للخطوة السابقة.|Open a supported lesson and press play. Mute or revisit steps as needed.",
  ],
  [
    "الأسئلة الوزارية|Past exams",
    "من الاختبارات اختر الأسئلة الوزارية ثم الدرس. اعتمد محاولتك قبل مراجعة التصحيح.|Choose past questions and a lesson under Tests. Submit before reviewing.",
  ],
  [
    "المعلّم الذكي|AI tutor",
    "اسأل عن فكرة محددة من الدرس ثم راجع المراجع المرفقة بالإجابة.|Ask a specific lesson question and check the cited references.",
  ],
  [
    "كيف أحكي مع نبراس؟|How can I speak to Nipras?",
    "افتح الشخصية واضغط احكي واسمح بالميكروفون. أنهِ الاتصال عند الانتهاء.|Open the assistant, tap Speak and allow microphone access. End the call when finished.",
  ],
  [
    "متابعة التقدم|Progress",
    "راجع نتائج الدروس والمحاولات من متابعة التقدّم وحدّد ما يحتاج مراجعة.|Open Progress to review results and find topics to revisit.",
  ],
  [
    "تجديد الاشتراك|Subscription renewal",
    "افتح الاشتراك والدفع، اختر باقة وراجع تاريخ التفعيل والمبلغ قبل التأكيد.|Choose a package under Billing and review activation date and amount before confirming.",
  ],
  [
    "من نحن|About us",
    "نبراس منصة لدراسة المنهاج الفلسطيني من خلال الدروس والتدريب والخطط.|Nipras supports the Palestinian curriculum with lessons, practice and study plans.",
  ],
  [
    "سياسة الخصوصية وشروط الاستخدام|Privacy & terms",
    "النصوص المعتمدة غير متاحة هنا حاليًا.|Approved policies are not available here yet.",
  ],
];
function Help() {
  const { data, setData, t, api } = usePrefs(),
    [stars, set] = useState(data.rating?.stars || 0),
    [msg, say] = useState("");
  return (
    <div className="ns-stack">
      <div className="ns-card">
        <h3>{t("دليل الاستخدام والأسئلة الشائعة|Guide and FAQ")}</h3>
        {guides.map(([a, b]) => (
          <details key={a}>
            <summary>{t(a)}</summary>
            <p>{t(b)}</p>
          </details>
        ))}
        <small>NIPRAS · {version}</small>
      </div>
      <form
        className="ns-card ns-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const rating = { stars, comment: e.target.comment.value };
          try {
            await api("/rating", "PUT", rating);
            setData((old) => ({ ...old, rating }));
            say(t("شكرًا لتقييمك|Thank you"));
          } catch (e) {
            say(e.message);
          }
        }}
      >
        <h3>{t("قيّم تجربتك|Rate your experience")}</h3>
        <div dir="ltr">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              className="text-3xl p-1"
              aria-label={String(n)}
              style={{ color: n <= stars ? "#da911d" : "#889b94" }}
              onClick={() => set(n)}
            >
              ★
            </button>
          ))}
        </div>
        <textarea
          name="comment"
          maxLength={800}
          defaultValue={data.rating?.comment}
          placeholder={t("تعليق اختياري|Optional comment")}
        />
        <button className="ns-primary" disabled={!stars}>
          {t("حفظ التقييم|Save rating")}
        </button>
        {msg}
        <Link to="/settings?section=support&new=1&idea=1">{t("إرسال اقتراح تطوير|Make a suggestion")}</Link>
      </form>
    </div>
  );
}
const noop = () => {};
function TeacherOptions() {
  const { settings, setSettings, positionKey } = useTutorCompanion(),
    { t } = usePrefs();
  return (
    <div className="ns-card ns-stack">
      <label>
        <input
          type="checkbox"
          disabled={!settings.microphone}
          checked={!!settings.wakeWord}
          onChange={(e) => setSettings({ ...settings, wakeWord: e.target.checked })}
        />{" "}
        {t("يا نبراس · استماع اختياري داخل المعلّم لهذه الجلسة|Wake word inside tutor for this session")}
      </label>
      <button
        className="ns-soft"
        onClick={() => {
          localStorage.removeItem(positionKey);
          alert(t("سيعود المعلّم لموضعه الأصلي عند فتحه|Position reset for next visit"));
        }}
      >
        {t("إعادة ضبط موضع المعلّم|Reset teacher position")}
      </button>
    </div>
  );
}
function Options({ section: k }) {
  const tools = useContext(StudyContext);
  const { p, t, api, focus, setFocus } = usePrefs();
  return (
    <>
      {k === "appearance" && (
        <div className="ns-preview">
          <h3>{t("هكذا تبدو مساحتك الدراسية|Your study space")}</h3>
          {format(p, new Date())}
        </div>
      )}
      {k === "study" && <Preferences onResult={noop} />}
      {k === "focus" && tools && (
        <div className="ns-actions">
          <button className="ns-soft" onClick={() => tools.open("focus")}>
            {t("إعدادات مؤقّت الدراسة|Timer settings")}
          </button>
          <button className="ns-soft" onClick={() => tools.open("streak")}>
            {t("إعدادات سلسلة الدراسة|Streak settings")}
          </button>
        </div>
      )}
      {k === "focus" && (
        <button className="ns-primary" onClick={() => setFocus(!focus)}>
          {focus ? t("خروج من التركيز|Exit focus") : t("بدء التركيز|Start focus")}
        </button>
      )}
      <div className="ns-card">
        <p>{t(info[k])}</p>
        {Object.entries(fields[k]).map(([name, spec]) => (
          <Field key={name} name={name} spec={spec} />
        ))}
      </div>
      {k === "voice" && <Voice />}
      {k === "tutor" && <TeacherOptions />}
      {k === "tutor" && (
        <div className="ns-card ns-actions">
          <Link to="/ai-tutor">{t("إدارة المحادثات|Manage chats")}</Link>
          <button
            className="ns-soft"
            onClick={async () => {
              if (confirm(t("حذف جميع محادثات المعلّم؟|Delete all tutor chats?")))
                try {
                  await api("/chats", "DELETE");
                  location.reload();
                } catch (e) {
                  alert(e.message);
                }
            }}
          >
            {t("حذف سجل المعلم|Delete tutor history")}
          </button>
        </div>
      )}
    </>
  );
}
const search = Object.entries(sections)
  .flatMap(([key, name]) => [
    [key, "", name],
    ...Object.entries(fields[key] || {}).map(([id, [label]]) => [key, id, label]),
  ])
  .concat([
    ["security", "password", "كلمة المرور|Password"],
    ["security", "deletion", "حذف الحساب|Delete account"],
  ]);
const simplify = (s) =>
  s
    .toLowerCase()
    .replace(/[ًٌٍَُِّْ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/^ال/, "")
    .trim();
export default function Settings() {
  const {
      auth: { user },
      signOut,
    } = useAuth(),
    { p, t, api, patch, error, retry, saving } = usePrefs();
  const [q, go] = useSearchParams(),
    [term, type] = useState(""),
    pos = useRef(0);
  const selected = q.get("section"),
    k = Object.hasOwn(sections, selected) ? selected : "account",
    target = q.get("field");
  useEffect(() => {
    const el = document.getElementById("ns-" + target);
    if (el) {
      el.scrollIntoView({ block: "center" });
      el.classList.add("ns-mark");
      const timer = setTimeout(() => el.classList.remove("ns-mark"), 1800);
      return () => {
        clearTimeout(timer);
        el.classList.remove("ns-mark");
      };
    }
    window.scrollTo(0, selected ? 0 : pos.current);
  }, [q]);
  if (user.role === "admin") return <Navigate to="/admin" replace />;
  if (error)
    return (
      <main className="ns ns-page">
        <button onClick={retry}>
          {error} · {t("إعادة المحاولة|Retry")}
        </button>
        <button
          className="ns-soft"
          onClick={() => confirm(t("تسجيل الخروج محليًا؟|Sign out locally?")) && signOut()}
        >
          {t("تسجيل الخروج|Sign out")}
        </button>
      </main>
    );
  function select(section, field) {
    if (!selected) pos.current = window.scrollY;
    type("");
    go(field ? { section, field } : { section });
  }
  const reset = (group) =>
    confirm(t("استعادة القيم الافتراضية دون حذف بياناتك؟|Reset preferences and keep your data?")) &&
    patch(Object.fromEntries(Object.keys(group).map((key) => [key, defaults[key]])));
  const pages = {
    account: <Account />,
    security: <Security />,
    billing: <Subscription embedded />,
    support: <Support />,
    help: <Help />,
  };
  const matches = search.filter(([, id, name]) => simplify(name + " " + id).includes(simplify(term)));
  return (
    <main className={"ns ns-page " + (selected ? "ns-selected" : "")}>
      <header>
        <Link to="/dashboard">
          <ArrowRight size={19} />
          {t("الرئيسية|Home")}
        </Link>
        <h1>{t("إعداداتي|My settings")}</h1>
        <p>{t("خصّص تجربتك في نبراس بالطريقة اللي بتناسبك.|Make Nipras work the way you study.")}</p>
        <div className="ns-search">
          <Search size={20} />
          <input
            type="search"
            value={term}
            onChange={(e) => type(e.target.value)}
            placeholder={t("ابحث في الإعدادات…|Search settings…")}
          />
          {term && (
            <div>
              {!matches.length && t("لا نتائج|No results")}
              {matches.map(([section, id, label]) => (
                <button key={section + id} onClick={() => select(section, id)}>
                  {t(label)} <small>{id && t(sections[section])}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>
      <div className="ns-layout">
        <aside className="ns-card">
          <div className="ns-student">
            {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : <b>{user.fullName[0]}</b>}
            <div>
              <strong>{user.fullName}</strong>
              <small>
                {streamLabel(user.stream)} · {tierLabel(user.subscription?.tier)} ·{" "}
                {user.subscription?.canAccess ? t("نشط|Active") : t("غير نشط|Inactive")}
              </small>
            </div>
          </div>
          {Object.entries(sections).map(([key, name], i) => {
            const Icon = icons[i];
            return (
              <button key={key} aria-current={k === key ? "page" : undefined} onClick={() => select(key)}>
                <Icon size={19} />
                {t(name)}
                <ChevronLeft size={15} />
              </button>
            );
          })}
        </aside>
        <section className="ns-stack" key={k}>
          <button className="ns-back" onClick={() => go({})}>
            → {t("كل الإعدادات|All settings")}
          </button>
          <div className="ns-actions">
            <h2>{t(sections[k])}</h2>
            <small role="status">
              {t(
                {
                  saving: "جارٍ الحفظ…|Saving…",
                  saved: "تم الحفظ ✓|Saved ✓",
                  error: "فشل الحفظ، راجع القيم وأعد المحاولة|Save failed, check values and retry",
                }[saving],
              )}
            </small>
          </div>
          {pages[k] || <Options section={k} />}
          <div className="ns-actions ns-bottom">
            {fields[k] && (
              <button onClick={() => reset(fields[k])}>
                <RotateCcw size={15} />
                {t("ضبط القسم|Reset section")}
              </button>
            )}
            <button onClick={() => reset(defaults)}>{t("استعادة كل الإعدادات|Reset all settings")}</button>
            <button onClick={() => select("security", "deletion")}>{t("حذف الحساب|Delete account")}</button>
          </div>
        </section>
      </div>
      <footer className="ns-actions ns-session">
        <button
          className="ns-soft"
          onClick={() =>
            confirm(t("تسجيل الخروج؟|Sign out?")) &&
            api("/logout", "POST")
              .then(() => signOut(true))
              .catch((e) => alert(e.message))
          }
        >
          <LogOut size={16} />
          {t("تسجيل الخروج|Sign out")}
        </button>
        <button className="ns-soft" onClick={() => logoutAll(api, signOut, t)}>
          {t("خروج من كل الأجهزة|Sign out everywhere")}
        </button>
      </footer>
    </main>
  );
}
