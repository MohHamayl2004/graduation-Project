import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { LifeBuoy, MessageCircle, ChevronLeft, Paperclip } from "lucide-react";
import { types, priorities, statuses } from "../../shared/preferences";
import { format, usePrefs } from "./provider";

async function image(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5242880)
    throw Error("JPG, PNG, WebP · 5 MB");
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 25000000) throw Error("أبعاد الصورة كبيرة");
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d");
    for (const width of [1440, 1024, 720, 480]) {
      const scale = Math.min(1, width / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", 0.77);
      if (url.length < 102400) return url;
    }
    throw Error("حجم الصورة كبير");
  } finally {
    bitmap.close();
  }
}
function Select({ list, value, change, name, all }) {
  const { t } = usePrefs();
  return (
    <select aria-label={t(name)} value={value} onChange={(e) => change(e.target.value)}>
      {all && <option value="">{t(name)}</option>}
      {Object.entries(list).map(([k, v]) => (
        <option key={k} value={k}>
          {t(v)}
        </option>
      ))}
    </select>
  );
}
function Status({ value }) {
  const { t } = usePrefs();
  return <span className={"ns-tag " + value}>● {t(statuses[value])}</span>;
}
function Compose({ create, send, busy }) {
  const [q] = useSearchParams(),
    { t } = usePrefs();
  const [type, choose] = useState(q.get("idea") ? "idea" : "technical"),
    [key] = useState(() => crypto.randomUUID()),
    [error, fail] = useState(""),
    [pending, set] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (pending || busy) return;
    set(true);
    fail("");
    try {
      const files = [...form.images.files];
      if (files.length > 3) throw Error(t("حتى ٣ صور|Up to 3 pictures"));
      const images = await Promise.all(files.map(image));
      if (
        await send({
          key,
          type,
          title: form.elements.namedItem("subject")?.value,
          text: form.elements.namedItem("message").value,
          images,
          context: form.elements.namedItem("context")?.value,
          action: "reply",
        })
      )
        form.reset();
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <form className="ns-card ns-form" onSubmit={submit}>
      {create && (
        <>
          <h3>{t("تذكرة جديدة|New ticket")}</h3>
          <Select name="نوع المشكلة|Category" list={types} value={type} change={choose} />
          <input name="subject" required maxLength={120} placeholder={t("عنوان المشكلة|Title")} />
          <input
            name="context"
            maxLength={240}
            defaultValue={q.get("context") || ""}
            placeholder={t("الصفحة أو الدرس ورقم السؤال إن وجد|Related page, lesson or question")}
          />
        </>
      )}
      <textarea
        name="message"
        required
        maxLength={3500}
        placeholder={
          create
            ? t("صف المشكلة دون كلمات مرور أو معلومات حساسة|Describe the issue without passwords or secrets")
            : t("اكتب ردّك|Your reply")
        }
      />
      <label>
        <Paperclip size={16} />
        {t("حتى ٣ صور، ٥ ميغابايت لكل صورة|Up to 3 images, 5 MB each")}
        <input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="ns-primary" disabled={busy || pending}>
        {create ? t("إرسال الطلب|Submit ticket") : t("إرسال الرد|Send reply")}
      </button>
    </form>
  );
}
export function AdminSupport() {
  const { api } = usePrefs(),
    [stats, set] = useState(),
    [q, go] = useSearchParams(),
    active = q.get("view") === "support";
  useEffect(() => {
    let ok = true;
    function refresh() {
      if (!document.hidden)
        api("/support/summary")
          .then((d) => ok && set(d))
          .catch(() => {});
    }
    refresh();
    const id = setInterval(refresh, 30000);
    return () => {
      ok = false;
      clearInterval(id);
    };
  }, [api, active]);
  return (
    <div className="ns ns-stack admin-no-print mb-6">
      <button className="ns-primary" onClick={() => go(active ? {} : { view: "support" })}>
        <LifeBuoy size={19} />
        {active ? "العودة للإدارة" : "الدعم الفني"} {stats?.unread > 0 && " · " + stats.unread + " غير مقروءة"}
      </button>
      {active && <Support admin stats={stats} update={set} />}
    </div>
  );
}
function Stats({ stats }) {
  const { counts, comments, ratings } = stats;
  const sum = (k) => counts.reduce((n, row) => n + row[k], 0);
  return (
    <div className="ns-card">
      <h3>
        التذاكر · {sum("count")} / غير مقروءة · {stats.unread}
      </h3>
      <div className="ns-actions">
        {Object.entries(statuses).map(([k, v]) => (
          <span key={k}>
            {v.split("|")[0]} · <b>{counts.find((x) => x._id === k)?.count || 0}</b>
          </span>
        ))}
      </div>
      <p>متوسط أول رد · {sum("answered") ? (sum("ms") / 60000 / sum("answered")).toFixed(1) + " دقيقة" : "—"}</p>
      <details>
        <summary>
          تقييم نبراس · {ratings?.mean.toFixed(1) || "—"} / 5 · {ratings?.count || 0} تقييم
        </summary>
        {comments.map((c) => (
          <p key={c._id}>
            {c.stars} ★ · {c.comment}
          </p>
        ))}
      </details>
    </div>
  );
}
export default function Support({ admin = false, stats, update }) {
  const { api, t, p } = usePrefs(),
    [q, go] = useSearchParams(),
    id = q.get("ticket"),
    create = q.has("new");
  const [filter, set] = useState({}),
    [list, fill] = useState(),
    [ticket, view] = useState(),
    [error, fail] = useState(""),
    [success, say] = useState(""),
    [busy, lock] = useState(false),
    [rev, bump] = useState(0),
    [preview, show] = useState("");
  const sent = useRef(false);
  const root = admin ? { view: "support" } : { section: "support" },
    path = "/support" + (id ? "/" + encodeURIComponent(id) : "");
  const params = new URLSearchParams(filter).toString();
  useEffect(() => {
    if (create) return;
    let live = true,
      loading = false;
    const refresh = async () => {
      if (!live || loading || document.hidden) return;
      loading = true;
      try {
        const d = await api(path + (id ? "" : "?" + params));
        if (!live) return;
        if (id) {
          view(d);
          if (admin ? d.adminUnread : d.studentUnread) await api(path + "/read", "POST", { at: d.updatedAt });
        } else fill(d);
        if (admin && live) update(await api("/support/summary"));
      } catch (e) {
        if (live) fail(e.message);
      } finally {
        loading = false;
      }
    };
    const first = setTimeout(refresh, 150),
      timer = setInterval(refresh, 20000);
    return () => {
      live = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [path, params, rev, create, api, admin]);
  function change(k, v) {
    set((old) => ({ ...old, page: 1, [k]: v }));
  }
  async function send(body) {
    if (sent.current) return false;
    sent.current = true;
    lock(true);
    fail("");
    try {
      const r = await api(path, create ? "POST" : "PATCH", body);
      if (create) {
        say(t("تم إرسال طلبك · |Ticket created · ") + r.number);
        go({ ...root, ticket: r.number }, { replace: true });
      }
      bump((n) => n + 1);
      return true;
    } catch (e) {
      fail(e.message);
      return false;
    } finally {
      sent.current = false;
      lock(false);
    }
  }
  const page = Number(filter.page || 1);
  const current = ticket?.number === id && ticket;
  return (
    <div className="ns-stack">
      {admin && stats && !id && <Stats stats={stats} />}
      <div className="ns-actions">
        {id || create ? (
          <button
            className="ns-soft"
            onClick={() => {
              say("");
              fail("");
              go(root);
            }}
          >
            → {t("التذاكر|Tickets")}
          </button>
        ) : (
          !admin && (
            <>
              <button className="ns-primary" onClick={() => go({ ...root, new: 1 })}>
                + {t("تذكرة جديدة|New ticket")}
              </button>
              <Link to="/settings?section=help">{t("الأسئلة الشائعة|FAQ")}</Link>
            </>
          )
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}
      {create ? (
        <Compose create send={send} busy={busy} />
      ) : id ? (
        current && (
          <>
            <div className="ns-card">
              <Status value={current.status} />
              <h3>{current.title}</h3>
              <p>
                {id} · {t(types[current.type])} · {t(priorities[current.priority])}
              </p>
              {admin && current.verifiedDeletion && <strong>طلب حذف مؤكد بكلمة المرور</strong>}
              {admin && (
                <p>
                  {current.owner?.fullName} · {current.owner?.email}
                </p>
              )}
              <small>
                {current.context} · {format(p, current.createdAt)}
              </small>
              {current.messages.map((m) => (
                <article key={m._id} className={"ns-chat " + (m.admin ? "team" : "")}>
                  <b>
                    {m.admin ? t("فريق الدعم|Support") : t("الطالب|Student")} · {format(p, m.at)}
                  </b>
                  <p dir="auto">{m.text}</p>
                  {m.images.map((url, i) => (
                    <button key={i} onClick={() => show(url)}>
                      <img width="130" alt={t("مرفق|Image")} src={url} />
                    </button>
                  ))}
                </article>
              ))}
              <div className="ns-actions">
                {["closed", "solved"].includes(current.status) && (
                  <button
                    className="ns-soft"
                    disabled={busy}
                    onClick={() => confirm(t("إعادة فتح التذكرة؟|Reopen ticket?")) && send({ action: "reopen" })}
                  >
                    {t("إعادة فتح|Reopen")}
                  </button>
                )}
                {current.status !== "closed" && (
                  <button
                    className="ns-soft"
                    disabled={busy}
                    onClick={() => confirm(t("إغلاق التذكرة؟|Close ticket?")) && send({ action: "close" })}
                  >
                    {t("إغلاق التذكرة|Close ticket")}
                  </button>
                )}
              </div>
            </div>
            {admin && (
              <div className="ns-card ns-form">
                <h3>إدارة التذكرة</h3>
                <Select
                  list={statuses}
                  name="الحالة"
                  value={current.status}
                  change={(value) => send({ action: "status", value })}
                />
                <Select
                  list={priorities}
                  name="الأولوية"
                  value={current.priority}
                  change={(value) => send({ action: "priority", value })}
                />
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    if (await send({ action: "note", value: f.note.value })) f.reset();
                  }}
                >
                  <textarea required maxLength="2000" name="note" placeholder="ملاحظة داخلية لا يراها الطالب" />
                  <button className="ns-soft" disabled={busy}>
                    حفظ الملاحظة
                  </button>
                </form>
                {current.privateLog.map((l) => (
                  <p key={l._id}>
                    {l.event} · {l.actor} · {format(p, l.at)}
                  </p>
                ))}
              </div>
            )}
            {current.status !== "closed" && <Compose key={id} send={send} busy={busy} />}
            {preview && (
              <dialog ref={(el) => el && !el.open && el.showModal()} onCancel={() => show("")}>
                <button onClick={() => show("")}>× {t("إغلاق|Close")}</button>
                <img src={preview} alt="" />
              </dialog>
            )}
          </>
        )
      ) : (
        <>
          <div className="ns-card ns-stack">
            {!admin && (
              <div className="ns-actions">
                {[
                  ["", "تذاكري|My tickets"],
                  ["open", "مفتوحة|Open"],
                  ["done", "محلولة ومغلقة|Resolved & closed"],
                ].map(([k, v]) => (
                  <button
                    key={k}
                    className={(filter.group || "") === k ? "ns-primary" : "ns-soft"}
                    onClick={() => change("group", k)}
                  >
                    {t(v)}
                  </button>
                ))}
              </div>
            )}
            <input
              type="search"
              placeholder={
                admin ? "الرقم أو العنوان أو الطالب أو البريد" : t("ابحث برقم التذكرة أو عنوانها|Number or title")
              }
              maxLength="90"
              value={filter.search || ""}
              onChange={(e) => change("search", e.target.value)}
            />
            {admin && (
              <div className="ns-actions">
                {[
                  [types, "type", "النوع"],
                  [statuses, "status", "الحالة"],
                  [priorities, "priority", "الأولوية"],
                ].map(([list, k, name]) => (
                  <Select
                    key={k}
                    all
                    list={list}
                    name={name}
                    value={filter[k] || ""}
                    change={(v) => change(k, v)}
                  />
                ))}
                <label>
                  من
                  <input type="date" value={filter.from || ""} onChange={(e) => change("from", e.target.value)} />
                </label>
                <label>
                  إلى
                  <input type="date" value={filter.to || ""} onChange={(e) => change("to", e.target.value)} />
                </label>
              </div>
            )}
            {list?.items.map((row) => (
              <button key={row.number} className="ns-ticket" onClick={() => go({ ...root, ticket: row.number })}>
                <MessageCircle size={20} />
                <span>
                  {(admin ? row.adminUnread : row.studentUnread) && "🔵 "}
                  <b>{row.title}</b> · {t(types[row.type])}
                  <small>
                    {row.number} · {t(priorities[row.priority])}
                  </small>
                  {admin && (
                    <small>
                      {row.owner?.fullName} · {row.owner?.email}
                    </small>
                  )}
                  <small>
                    {format(p, row.createdAt)} · {t("آخر تحديث|Updated")} {format(p, row.updatedAt)}
                  </small>
                </span>
                <Status value={row.status} />
                <ChevronLeft size={18} />
              </button>
            ))}
            {!list?.items.length && <p>{list ? t("لا توجد تذاكر هنا|No tickets here") : "…"}</p>}
            {list?.total > 12 && (
              <div className="ns-actions">
                <button disabled={page === 1} onClick={() => change("page", page - 1)}>
                  →
                </button>
                {page} / {Math.ceil(list.total / 12)}
                <button disabled={page * 12 >= list.total} onClick={() => change("page", page + 1)}>
                  ←
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
