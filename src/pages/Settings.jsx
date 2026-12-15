import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import { updateAvatar } from "../services/authService";
import { prepareProfileAvatar } from "../utils/profileAvatar";
export default function Settings() {
  const {
    auth: { token, user },
    signOut,
    updateUser,
  } = useAuth();
  const [message, setMessage] = useState("");
  const locked = Date.parse(user.nameAvailableAt) > Date.now();
  async function save(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const result = await apiRequest("/auth/me", {
        method: "PATCH",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify(data),
      });
      if (data.password) return signOut();
      updateUser(result.user);
      setMessage("حُفظ الاسم");
    } catch (e) {
      setMessage(e.message);
    }
  }
  async function photo(file) {
    try {
      const result = await updateAvatar(file ? await prepareProfileAvatar(file) : "", token);
      updateUser(result.user);
      setMessage("حُفظت الصورة");
    } catch (e) {
      setMessage(e.message);
    }
  }
  const card = "mt-5 grid gap-4 rounded-3xl bg-white p-6 shadow-sm",
    field = "block w-full rounded-xl border p-3 mt-2",
    btn = "rounded-xl bg-primary p-3 text-white disabled:opacity-50";
  return (
    <main className="mx-auto max-w-xl p-5 text-ink">
      <Link to="/dashboard">→ الرئيسية</Link>
      <h1 className="mt-6 text-3xl font-bold">إعدادات الحساب</h1>
      <p role="status" className="sticky top-2 bg-surface">
        {message}
      </p>
      <section className={card}>
        {user.avatarUrl && (
          <>
            <img className="h-20 w-20 rounded-full" alt="صورتي" src={user.avatarUrl} />
            <button onClick={() => photo(null)}>إزالة الصورة</button>
          </>
        )}
        <label>
          الصورة الشخصية
          <input
            type="file"
            className={field}
            accept="image/*"
            onChange={(e) => e.target.files[0] && photo(e.target.files[0])}
          />
        </label>
      </section>
      <form className={card} onSubmit={save}>
        <label>
          الاسم الظاهر
          <input className={field} name="fullName" defaultValue={user.fullName} disabled={locked} required />
        </label>
        <p>
          {locked
            ? "التعديل التالي " + new Date(user.nameAvailableAt).toLocaleString("ar-PS")
            : "يمكن تعديل الاسم مرة كل ستة أشهر"}
        </p>
        <button className={btn} disabled={locked}>
          حفظ الاسم
        </button>
      </form>
      {user.provider === "google" ? (
        <a className={card} href="https://myaccount.google.com/security">
          إدارة كلمة المرور عبر Google
        </a>
      ) : (
        <form className={card} onSubmit={save}>
          <label>
            كلمة المرور الحالية
            <input className={field} type="password" name="current" required />
          </label>
          <label>
            كلمة المرور الجديدة
            <input className={field} name="password" type="password" required minLength={8} />
          </label>
          <button className={btn}>تغيير كلمة المرور وتسجيل الخروج</button>
        </form>
      )}
    </main>
  );
}
