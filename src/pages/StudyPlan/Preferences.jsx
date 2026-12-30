import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../services/api";
import { emptyVarkAnswers, varkQuestions, VARK_LABELS, VARK_VERSION } from "../../../shared/varkQuestionnaire";
import "./preferences.css";

const count = varkQuestions.length;
const path = "/study-plan/assessment";
const headers = token => ({ Authorization: "Bearer " + token });

function Questionnaire({ token, initial, onSaved, close }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const queue = useRef(Promise.resolve());
  const lastWrite = useRef(null);
  const source = initial?.draft || initial;
  const [answers, setAnswers] = useState(() => source?.answers?.length === count ? source.answers : emptyVarkAnswers());
  const [cursor, setCursor] = useState(initial?.completedAt && !initial.draft ? 0 : source?.cursor || 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(Boolean(initial?.completedAt && !initial.draft));
  const question = varkQuestions[cursor];
  const answered = answers.filter(choices => choices.length).length;
  const last = cursor === count - 1;
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, []);
  useEffect(() => {
    dialog.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [cursor, review]);

  // Serialize changes so rapid multi-select taps cannot overwrite a later page.
  function persist(choices, position, complete = false) {
    const previous = lastWrite.current;
    if (!complete && previous?.choices === choices && previous.position === position) return previous.write;
    const write = queue.current.then(() => apiRequest(path, {
      method: "PUT", headers: headers(token), keepalive: true,
      body: JSON.stringify({ version: VARK_VERSION, answers: choices, cursor: position, complete })
    }));
    lastWrite.current = { choices, position, write };
    queue.current = write.catch(() => {
      if (lastWrite.current?.write === write) lastWrite.current = null;
    });
    return write;
  }
  function toggle(id) {
    const next = answers.map((choices, i) => i !== cursor ? choices :
      choices.includes(id) ? choices.filter(c => c !== id) : [...choices, id]);
    setAnswers(next);
    setError("");
    persist(next, cursor).catch(e => setError(e.message));
  }
  async function save(position, complete = false, leave = false) {
    if (saving) return;
    if (review) return close();
    setSaving(true);
    setError("");
    try {
      const { assessment } = await persist(answers, position, complete);
      onSaved(assessment);
      if (complete || leave) close();
      else setCursor(position);
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }
  function exit() {
    if (!lastWrite.current && !error) return close();
    return save(cursor, false, true);
  }

  return (
    <dialog className="prefs-modal" ref={dialog} dir="rtl" aria-labelledby="pref-title"
      onCancel={event => { event.preventDefault(); exit(); }}>
      <header>
        <h2 id="pref-title">تفضيلات التعلّم</h2>
        <button type="button" disabled={saving} onClick={exit} aria-label="إغلاق تفضيلات التعلّم"><X size={20} /></button>
      </header>
      {review ? (
        <>
          <p>هذه تفضيلاتك حسب اختياراتك، وليست تقييمًا لقدراتك.</p>
          <p>عدد المرات اللي اخترت فيها كل طريقة</p>
          <dl>{Object.entries(VARK_LABELS).map(([id, label]) =>
            <div key={id}><dt>{label}</dt><dd>{initial.scores[id]}</dd></div>)}</dl>
          <div className="prefs-actions">
            <button className="map-primary" onClick={() => setReview(false)}>مراجعة إجاباتي</button>
            <button className="map-link" onClick={close}>العودة إلى الخطة</button>
          </div>
        </>
      ) : (
        <>
          <p>اختر إجابة أو أكثر. ما في إجابة صح أو غلط، وبتقدر ترجع لخطتك بأي وقت.</p>
          <strong>السؤال {cursor + 1} من {count}</strong>
          <progress value={answered} max={count} aria-label="عدد الأسئلة المجابة" />
          <fieldset disabled={saving} className="mt-4">
            <legend ref={heading} tabIndex={-1} className="mb-3 text-lg font-semibold leading-9">{question.text}</legend>
            <div className="space-y-3">
              {question.options.map((option) => (
                <label key={option.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${answers[cursor].includes(option.id) ? "border-primary bg-primary-tint" : "border-border bg-surface-raised hover:bg-surface-alt"}`}>
                  <input type="checkbox" className="mt-1.5 h-4 w-4 shrink-0 accent-primary" checked={answers[cursor].includes(option.id)} onChange={() => toggle(option.id)} />
                  <span className="leading-7">{option.text}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="prefs-actions">
            <button className="map-link" disabled={saving || !cursor} onClick={() => save(cursor - 1)}>السابق</button>
            <button className="map-primary" disabled={saving || !answers[cursor].length} onClick={() => {
              if (last && answered < count) return save(answers.findIndex(a => !a.length));
              save(last ? cursor : cursor + 1, last);
            }}>{saving ? "جارٍ الحفظ…" : !last ? "التالي" : answered < count ? "إكمال الأسئلة المتبقية" : "حفظ التفضيلات والعودة للخطة"}</button>
          </div>
          <button className="map-link" disabled={saving} onClick={exit}>حفظ والعودة إلى خطتي</button>
        </>
      )}
      {error && <div role="alert">{error} <button className="map-link" onClick={close}>العودة دون حفظ آخر تعديل</button></div>}
    </dialog>
  );
}

export default function Preferences({ plan, save, onResult }) {
  const { auth } = useAuth();
  const [assessment, setAssessment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    apiRequest(path, { headers: headers(auth.token), signal: controller.signal })
      .then(({assessment: saved}) => {
        if (controller.signal.aborted) return;
        if (saved && saved.version !== VARK_VERSION) throw new Error("نسخة التفضيلات المحفوظة مختلفة. يمكنك متابعة خطتك.");
        setAssessment(saved);
      })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [auth.token, retry]);

  useEffect(() => { onResult?.(assessment); }, [assessment, onResult]);
  const complete = Boolean(assessment?.completedAt);
  const draft = assessment?.draft || (!complete && assessment);
  const pending = complete && Object.keys(plan?.configurations || {}).some(id => {
    const used = plan.activityProfiles?.[id];
    return used?.version !== assessment.version ||
      Object.keys(VARK_LABELS).some(key => used.scores?.[key] !== assessment.scores[key]);
  });
  async function apply() {
    setUpdating(true);
    setNotice("");
    try {
      await save({ expectedRevision: plan.revision || 0 }, "/preferences");
      setNotice("تحدّث توزيع الأنشطة، وظلّ جدولك وتقدّمك محفوظين.");
    } catch (e) { setNotice(e.message); }
    finally { setUpdating(false); }
  }
  if (loading) return <p className="text-center" role="status">نستعيد تفضيلاتك…</p>;
  if (error) return <div className="prefs-card" role="alert">{error}
    <button className="map-link" onClick={() => setRetry(n => n + 1)}>إعادة المحاولة</button></div>;
  const action = draft ? "كمّل اكتشاف تفضيلاتك" : complete ? "مراجعة تفضيلاتي" : "اكتشف طريقة الدراسة اللي بتفضّلها";
  return (
    <section className="prefs-card" aria-label="تفضيلات التعلّم">
      <div className="prefs-heading">
        <SlidersHorizontal size={21} aria-hidden="true" />
        <h2>{complete ? pending ? "تفضيلاتك محفوظة للخطط الجديدة" : "خطتك مخصّصة حسب تفضيلاتك" :
          later ? "تفضيلات التعلّم · اختياري" : "خلّينا نرتّب الدراسة على طريقتك"}</h2>
      </div>
      {!complete && !later && <p>جاوب على {count} سؤال بسيط عن طريقة الدراسة اللي بتفضّلها، عشان نخصّص أنشطة خطتك بشكل أنسب إلك. الخطوة اختيارية، وبتقدر تعملها بأي وقت.</p>}
      {draft && <p>وصلت للسؤال {draft.cursor + 1} من {count}. {complete ? "تفضيلاتك السابقة بتضل محفوظة لحد ما تكمّل التعديل." : "لحد ما تكمّل، بنوزّع الأنشطة بشكل متوازن."}</p>}
      {pending && <p>بتقدر تحدّث توزيع وقت الأنشطة في خططك الحالية بدون تغيير المواعيد أو التقدّم.</p>}
      <div className="prefs-actions">
        <button className={later || complete ? "map-link" : "map-primary"} disabled={updating}
          onClick={() => { setOpen(true); setNotice(""); }}>{action}</button>
        {!complete && !later && save && <button className="map-link" onClick={event => {
          const map = event.currentTarget.closest(".course-map");
          setLater(true);
          requestAnimationFrame(() => map?.querySelector(".map-plans, .study-arc, .map-empty")?.scrollIntoView({block:"start"}));
        }}>لاحقًا، أكمل لخطتي</button>}
        {pending && <button className="map-primary" disabled={updating} onClick={apply}>
          {updating ? "جارٍ التحديث…" : "تحديث توزيع الأنشطة في خططي الحالية"}
        </button>}
      </div>
      {notice && <p role="status">{notice}</p>}
      {open && <Questionnaire token={auth.token} initial={assessment} onSaved={setAssessment} close={() => setOpen(false)} />}
    </section>
  );
}
