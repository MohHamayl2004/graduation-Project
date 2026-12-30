import { useState, useEffect } from "react";
import { Eye, EyeOff, Monitor, Download } from "lucide-react";
import { academicStreams } from "../../shared/academicStreams";
import { palestinianCities } from "../../shared/subscriptions";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import { updateAvatar } from "../services/authService";
import { prepareProfileAvatar } from "../utils/profileAvatar";
import { usePrefs, format } from "./provider";

export function Account() {
  const {
      auth: { user: u, token },
      updateUser,
    } = useAuth(),
    { p, api, t } = usePrefs();
  const [message, say] = useState(""),
    [busy, set] = useState(false);
  const locked = Date.parse(u.nameAvailableAt) > Date.now();
  async function run(action) {
    set(true);
    say("");
    try {
      updateUser((await action()).user);
      say(t("تم الحفظ|Saved"));
    } catch (e) {
      say(e.message);
    } finally {
      set(false);
    }
  }
  function save(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    if (
      body.stream !== u.stream &&
      !confirm(
        t(
          "تغيير الفرع يغيّر المواد والخطط الظاهرة ويحتفظ بتقدمك السابق. متابعة؟|Changing stream changes visible subjects and plans. Previous progress stays saved. Continue?",
        ),
      )
    )
      return;
    run(() => api("/account", "PATCH", { ...body, confirmStream: true }));
  }
  return (
    <form className="ns-card ns-form" onSubmit={save} key={u.fullName + u.stream + u.city + u.birthDate}>
      <div className="ns-actions">
        <label className="ns-soft">
          {t("تغيير الصورة|Change photo")}
          <input
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files[0];
              if (file) run(async () => updateAvatar(await prepareProfileAvatar(file), token));
              e.target.value = "";
            }}
          />
        </label>
        {u.avatarUrl && (
          <button
            type="button"
            disabled={busy}
            onClick={() => confirm(t("حذف الصورة؟|Delete photo?")) && run(() => updateAvatar("", token))}
          >
            {t("حذف الصورة|Remove photo")}
          </button>
        )}
      </div>
      <div className="ns-grid">
        <label>
          {t("الاسم الكامل|Full name")}
          <input
            name="fullName"
            readOnly={locked}
            defaultValue={u.fullName}
            minLength={2}
            maxLength={120}
            required
          />
          <small>
            {locked ? format(p, u.nameAvailableAt) : t("يمكن تغييره كل ستة أشهر|Change once every six months")}
          </small>
        </label>
        <label>
          {t("البريد الإلكتروني|Email")}
          <input readOnly dir="ltr" value={u.email} />
        </label>
        <label>
          {t("تاريخ الميلاد|Date of birth")}
          <input
            type="date"
            name="birthDate"
            min="1900-01-01"
            max={new Date().toISOString().slice(0, 10)}
            defaultValue={u.birthDate?.slice(0, 10)}
            required
          />
        </label>
        <label>
          {t("المدينة|City")}
          <select required name="city" defaultValue={u.city || ""}>
            <option value="">—</option>
            {palestinianCities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          {t("الفرع|Stream")}
          <select required name="stream" defaultValue={u.stream || ""}>
            <option value="">—</option>
            {academicStreams.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <div>
          <p>{u.schoolBenefit?.schoolName}</p>
          {t("معرّف الطالب|Student ID")} · {u.niprasId || u._id}
          <small>
            {t("عضو منذ|Joined")} {format(p, u.createdAt, { dateStyle: "medium" })}
          </small>
        </div>
      </div>
      <div className="ns-actions">
        <button className="ns-primary" disabled={busy}>
          {t("حفظ التغييرات|Save changes")}
        </button>
        <button type="reset" onClick={() => say("")}>
          {t("إلغاء|Cancel")}
        </button>
        <span role="status">{message}</span>
      </div>
    </form>
  );
}
export function logoutAll(api, signOut, t) {
  if (confirm(t("تسجيل الخروج من جميع الأجهزة؟|Sign out everywhere?")))
    api("/devices/all", "DELETE")
      .then(() => signOut(true))
      .catch((e) => alert(e.message));
}
export function Security() {
  const {
      auth: { user: u, token },
      signOut,
    } = useAuth(),
    { p, api, t } = usePrefs();
  const [visible, toggle] = useState(false),
    [sessions, set] = useState(),
    [message, say] = useState(""),
    [busy, lock] = useState(false);
  const load = () => api("/devices").then(set);
  useEffect(() => {
    load().catch((e) => say(e.message));
  }, [api]);
  async function run(fn) {
    lock(true);
    say("");
    try {
      await fn();
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  function password(e) {
    e.preventDefault();
    const { current, password, repeat } = Object.fromEntries(new FormData(e.currentTarget));
    if (password !== repeat) return say(t("كلمتا المرور غير متطابقتين|Passwords differ"));
    if (confirm(t("تغيير كلمة المرور وإنهاء كل الجلسات؟|Change password and end all sessions?")))
      run(async () => {
        await apiRequest("/auth/me", {
          method: "PATCH",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({ current, password }),
        });
        signOut();
      });
  }
  async function download() {
    const blob = new Blob([JSON.stringify(await api("/export"), null, 2)], { type: "application/json" }),
      a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Nipras.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function remove(e) {
    e.preventDefault();
    const f = e.currentTarget,
      body = Object.fromEntries(new FormData(f));
    if (confirm(t("تأكيد إرسال طلب حذف الحساب نهائيًا للإدارة؟|Send permanent deletion request to support?")))
      run(async () => {
        const { number } = await api("/deletion", "POST", body);
        f.reset();
        say(t("رقم طلب الحذف|Deletion request") + " · " + number);
        alert(number);
      });
  }
  return (
    <div className="ns-stack">
      {message && <p role="status">{message}</p>}
      {u.provider !== "google" && (
        <form id="ns-password" className="ns-card ns-form" onSubmit={password}>
          <h3>{t("كلمة المرور|Password")}</h3>
          {Object.entries({
            current: "كلمة المرور الحالية|Current password",
            password: "كلمة المرور الجديدة|New password",
            repeat: "تأكيد كلمة المرور|Confirm password",
          }).map(([name, title]) => (
            <label key={name}>
              {t(title)}
              <input
                name={name}
                type={visible ? "text" : "password"}
                required
                autoComplete={name === "current" ? "current-password" : "new-password"}
                minLength={name === "current" ? 1 : 8}
                maxLength={72}
                dir="ltr"
              />
            </label>
          ))}
          <div className="ns-actions">
            <button type="button" className="ns-soft" onClick={() => toggle(!visible)}>
              {visible ? <EyeOff /> : <Eye />}
              {t("إظهار / إخفاء|Show / hide")}
            </button>
            <button disabled={busy} className="ns-primary">
              {t("تغيير كلمة المرور|Change password")}
            </button>
          </div>
        </form>
      )}
      <div className="ns-card">
        <h3>{t("الأجهزة والجلسات|Devices & sessions")}</h3>
        {t("آخر دخول نشط|Latest active login")} · {format(p, sessions?.items[0]?.signedAt)}
        {sessions?.items.map((d) => (
          <div className="ns-row" key={d._id}>
            <Monitor />
            <span>
              {d.device} {d._id === sessions.current && t("· هذا الجهاز|· This device")}
              <small>{format(p, d.signedAt)}</small>
            </span>
            <button
              disabled={busy}
              className="ns-soft"
              onClick={() =>
                confirm(t("إنهاء الجلسة؟|End session?")) &&
                run(async () => {
                  await api("/devices/" + d._id, "DELETE");
                  if (d._id === sessions.current) signOut(true);
                  else await load();
                })
              }
            >
              {t("خروج|Sign out")}
            </button>
          </div>
        ))}
        <button className="ns-soft" onClick={() => run(download)}>
          <Download size={18} />
          {t("تنزيل بياناتي|Download my data")}
        </button>
      </div>
      <form id="ns-deletion" className="ns-card ns-form ns-danger" onSubmit={remove}>
        <h3>{t("طلب حذف الحساب نهائيًا|Request account deletion")}</h3>
        <p>
          {t(
            "تراجع الإدارة الطلب قبل حذف الحساب والخطط والنتائج والمحادثات والتذاكر. تُحفظ الإيصالات المالية وسجل الإدارة.|Staff review your request before deleting your account, plans, results, chats and tickets. Financial receipts and administrative audit records are retained.",
          )}
        </p>
        {u.provider === "google" ? (
          t("يتطلب إعادة تحقق عبر Google غير متاحة حاليًا|Google reauthentication unavailable")
        ) : (
          <>
            {" "}
            <input name="email" type="email" placeholder={t("أكّد البريد|Confirm email")} required />
            <input
              name="password"
              autoComplete="current-password"
              type="password"
              placeholder={t("كلمة المرور|Password")}
              required
            />
            <button disabled={busy}>{t("إرسال طلب الحذف|Submit deletion request")}</button>
          </>
        )}
      </form>
    </div>
  );
}
