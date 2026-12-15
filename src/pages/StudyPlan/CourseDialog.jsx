import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen, CalendarDays, Check, ChevronDown, X } from "lucide-react";
import { days, localDate } from "../../../shared/learningMap";
import MathText from "../AITutor/components/MathText";
import SubjectArt from "./SubjectArt";
import { colors, nameOf, progress, bookUrl } from "./course";

function Schedule({ settings, set }) {
  const change = (patch) => set({ ...settings, ...patch });
  return (
    <div className="course-time">
      <p>تتقاسم كل المواد هذا الوقت بتوقيت فلسطين. مدّة الدرس ٣٠ دقيقة والمراجعة ١٥ دقيقة.</p>
      <div className="course-fields">
        <label>
          وقت البداية
          <input
            type="time"
            required
            value={settings.hour}
            onChange={(e) => change({ hour: e.target.value })}
          />
        </label>
        <label>
          العلامة المستهدفة
          <input
            type="number"
            placeholder="اختياري"
            min="1"
            max="100"
            value={settings.targetGrade ?? ""}
            onChange={(e) => change({ targetGrade: e.target.value ? Number(e.target.value) : null })}
          />
        </label>
        <label>
          موعد الامتحان
          <input
            type="date"
            min={localDate()}
            value={settings.examDate || ""}
            onChange={(e) => change({ examDate: e.target.value || null })}
          />
        </label>
      </div>
      <div className="course-days">
        {days.map((day, i) => (
          <label key={day}>
            {day}
            <select
              value={settings.budgets[i]}
              onChange={(e) =>
                change({ budgets: settings.budgets.map((n, j) => (i === j ? Number(e.target.value) : n)) })
              }
            >
              {Array.from({ length: 13 }, (_, k) => (
                <option key={k} value={30 * k}>
                  {k ? 30 * k + " د" : "راحة"}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}

function Feedback({ subject, result }) {
  if (result?.status !== "completed") return null;
  const label = (id) => subject.lessons.find((l) => l.id === id)?.label;
  return (
    <section className="course-feedback">
      <h3>
        نتيجة اختبار المستوى · {result.correct} من {result.total}
      </h3>
      <p>
        {result.weakLessonIds.length
          ? "نقترح أن تراجع أولًا " + label(result.recommendedLessonId) + ". أضفنا مراجعة قصيرة إلى خطتك."
          : "يمكنك البدء من " + label(result.recommendedLessonId) + "."}
      </p>
      {result.feedback?.length > 0 && (
        <details>
          <summary>راجع إجاباتك</summary>
          {result.feedback.map((item, i) => (
            <p key={i}>
              <b>{label(item.lessonId)} · </b>
              <MathText text={item.explanation} />
            </p>
          ))}
        </details>
      )}
    </section>
  );
}

function Assessment({ questions, answers, setAnswers }) {
  return (
    <div className="course-quiz">
      <h2>اختبار المستوى</h2>
      <p>
        أجبت عن {Object.keys(answers).length} من {questions.length} أسئلة
      </p>
      {questions.map((q, i) => (
        <fieldset key={q.id}>
          <legend>
            {i + 1}. <MathText text={q.prompt} />
          </legend>
          {q.choices.map((c) => (
            <button
              type="button"
              key={c.id}
              data-testid={"answer-" + i}
              aria-pressed={answers[q.id] === c.id}
              onClick={() => setAnswers({ ...answers, [q.id]: c.id })}
            >
              <MathText text={c.label} />
            </button>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

export default function CourseDialog({ subject, initial, data, save, placement, close, origin }) {
  const dialog = useRef(null),
    body = useRef(null);
  const { plan } = data;
  const { config, verified, reported, next, percent } = subject ? progress(subject, data) : {};
  const [page, setPage] = useState(initial);
  const [mode, setMode] = useState(config?.mode || "zero");
  const [lessonId, setLesson] = useState(config?.lessonId || subject?.lessons[0].id);
  const [topicId, setTopic] = useState(config?.topicId || "");
  const [settings, setSettings] = useState(() => ({
    budgets: plan?.budgets || [60, 0, 60, 0, 60, 0, 0],
    hour: plan?.hour || "16:00",
    targetGrade: plan?.targetGrade ?? null,
    examDate: plan?.examDate ?? null,
  }));
  const [questions, setQuestions] = useState(null),
    [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [saved, setSaved] = useState(null);
  const lesson = subject?.lessons.find((l) => l.id === lessonId);
  const unit = subject?.units.find((u) => u.id === lesson?.unitId);
  const terms = [...new Set(subject?.units.map((u) => u.term).filter(Boolean))];
  const choose = (id) => {
    setLesson(id);
    setTopic("");
    setAnswers({});
    setQuestions(null);
    setError("");
  };
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    if (origin && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const box = el.getBoundingClientRect();
      el.animate(
        [
          {
            opacity: 0,
            transform:
              "translate(" +
              (origin.x - box.x - box.width / 2) * 0.42 +
              "px," +
              (origin.y - box.y - box.height / 2) * 0.42 +
              "px) scale(.77)",
          },
          { opacity: 1, transform: "none" },
        ],
        { duration: 320, easing: "cubic-bezier(.18,.8,.2,1)" },
      );
    }
    return () => el.close();
  }, [origin]);
  useEffect(() => {
    body.current.scrollTop = 0;
  }, [page]);
  const load = useRef(placement);
  load.current = placement;
  useEffect(() => {
    if (mode !== "continue" || !subject || page !== "edit") return;
    const controller = new AbortController();
    setQuestions(null);
    load
      .current(subject.id, lessonId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setQuestions(result.questions);
      })
      .catch(() => {
        if (!controller.signal.aborted) setQuestions([]);
      });
    return () => controller.abort();
  }, [mode, lessonId, subject, page]);
  async function submit(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const start = mode === "zero" ? subject?.lessons[0] : lesson;
      const input = {
        ...settings,
        curriculumVersion: data.coverage.curriculumVersion,
        expectedRevision: plan?.revision || 0,
      };
      if (subject)
        Object.assign(input, {
          subjectId: subject.id,
          mode,
          unitId: start.unitId,
          lessonId: start.id,
          topicId: (mode === "continue" && topicId) || null,
          ...(action === "assess" && { answers }),
        });
      const result = action === "log" ? await save({ lessonId: next.id }, "/log") : await save(input);
      setSaved(result);
      setPage(action === "log" ? "logged" : "saved");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const finish = (label, action = "save", disabled = false) => (
    <button
      type="button"
      className="map-primary"
      data-testid="save-subject"
      disabled={disabled || busy}
      onClick={() => submit(action)}
    >
      {busy ? "جارٍ الحفظ…" : label}
      <ArrowLeft size={18} />
    </button>
  );
  const skip = (
    <button
      className="map-link"
      type="button"
      data-testid="skip-test"
      disabled={busy}
      onClick={() => submit("skip")}
    >
      تخطي الاختبار والمتابعة
    </button>
  );
  const active = saved?.configurations?.[subject?.id] || config;
  const first = subject?.lessons.find((l) => l.id === active?.lessonId);
  const selectedTopic = first?.topics?.find((t) => t.id === active.topicId);
  const nextPath = (next?.id === first?.id && selectedTopic?.path) || next?.path;
  const weekly = settings.budgets.reduce((sum, n) => sum + n, 0);
  return (
    <dialog
      className="course-dialog"
      ref={dialog}
      aria-labelledby="course-title"
      dir="rtl"
      style={colors(subject?.id)}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) close();
      }}
    >
      <div className="course-shell">
        <header>
          {subject ? (
            <span>
              <SubjectArt id={subject.id} />
            </span>
          ) : (
            <CalendarDays />
          )}
          <div>
            <h2 id="course-title">{subject ? nameOf(subject) : "وقت الدراسة الأسبوعي"}</h2>
            {subject && (
              <small>
                {subject.units.length} وحدات · {subject.lessons.length} درسًا · أنجزت {percent}٪
              </small>
            )}
          </div>
          <button aria-label="إغلاق" data-testid="close-dialog" onClick={close} disabled={busy}>
            <X size={20} />
          </button>
        </header>
        <div className="course-body" ref={body}>
          {page === "logged" ? (
            <div data-testid="saved">
              <h2>
                <Check size={24} /> سُجّلت قراءة الدرس
              </h2>
              <p>أضفنا القراءة إلى تقدّمك من الكتاب حسب إفادتك. لم تتغيّر درجة الإتقان.</p>
              {next && <p>درسُك التالي · {next.label}</p>}
            </div>
          ) : page === "saved" ? (
            <div data-testid="saved">
              <h2>
                <Check size={24} /> حُفظت خطتك
              </h2>
              {first && (
                <p>
                  نقطة البداية · {first.unit} — {first.label} {selectedTopic && " · " + selectedTopic.label}
                </p>
              )}
              {active?.selfReported.length > 0 && (
                <p>
                  سجّلنا {active.selfReported.length} من الدروس السابقة حسب إفادتك، دون إضافة إتقان تلقائي.
                </p>
              )}
              <Feedback subject={subject} result={active?.placement} />
              <p>لديك {saved.sessions.length} جلسات لكل المواد في جدولك.</p>
            </div>
          ) : page === "schedule" ? (
            <Schedule settings={settings} set={setSettings} />
          ) : page === "view" ? (
            <>
              <h2>{next ? "درسُك التالي" : "أتممت الدروس المخططة"}</h2>
              {next && (
                <p>
                  {next.unit} · {next.label} {next.id === first?.id && selectedTopic?.label}
                </p>
              )}
              <p>
                دروس مكتملة داخل نبراس · {verified} &nbsp; | &nbsp; دروس من الكتاب حسب إفادتك · {reported}
              </p>
              <p>
                بدأت من {first?.label} · دروس سابقة حسب إفادتك {config.selfReported.length}
              </p>
              <Feedback subject={subject} result={config.placement} />
              <button type="button" className="map-link" onClick={() => setPage("edit")}>
                تعديل نقطة البداية
              </button>
            </>
          ) : page === "quiz" ? (
            <Assessment questions={questions} answers={answers} setAnswers={setAnswers} />
          ) : (
            <>
              <h2>من أين ترغب أن تبدأ دراسة هذه المادة؟</h2>
              {config && (
                <p>
                  بدايتك الحالية · {first?.unit} — {first?.label}. ستبقى نتائجك المحفوظة.
                </p>
              )}
              <div className="course-options">
                {[
                  [
                    "zero",
                    "البدء من الصفر",
                    "سأبدأ بدراسة المادة من الوحدة الأولى، وأتقدم تدريجيًا وفق خطة دراسية منظمة.",
                  ],
                  [
                    "continue",
                    "المتابعة من حيث وصلت",
                    "لقد درست جزءًا من المادة مسبقًا، وأريد متابعة الدراسة من مستواي الحالي.",
                  ],
                ].map(([key, title, hint]) => (
                  <button
                    key={key}
                    data-testid={"mode-" + key}
                    aria-pressed={mode === key}
                    onClick={() => setMode(key)}
                  >
                    <b>
                      <i />
                      {title}
                    </b>
                    <span>{hint}</span>
                  </button>
                ))}
              </div>
              {mode === "zero" ? (
                <details className="course-outline">
                  <summary>
                    <BookOpen size={18} /> تبدأ من {subject.lessons[0].label} · عرض الوحدات{" "}
                    <ChevronDown size={16} />
                  </summary>
                  <ol>
                    {subject.units.map((u) => (
                      <li key={u.id}>
                        {u.name} · {u.lessons.length} دروس
                      </li>
                    ))}
                  </ol>
                </details>
              ) : (
                <>
                  <div className="course-fields">
                    {terms.length > 0 && (
                      <label>
                        الفصل الدراسي
                        <select
                          data-testid="term"
                          value={unit.term}
                          onChange={(e) =>
                            choose(subject.units.find((u) => u.term === e.target.value).lessons[0].id)
                          }
                        >
                          {terms.map((term) => (
                            <option key={term}>{term}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label>
                      الوحدة
                      <select
                        data-testid="unit"
                        value={unit.id}
                        onChange={(e) =>
                          choose(subject.units.find((u) => u.id === e.target.value).lessons[0].id)
                        }
                      >
                        {subject.units
                          .filter((u) => !unit.term || u.term === unit.term)
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      الدرس
                      <select data-testid="lesson" value={lessonId} onChange={(e) => choose(e.target.value)}>
                        {unit.lessons.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!!lesson.topics?.length && (
                      <label>
                        الموضوع
                        <select
                          data-testid="topic"
                          value={topicId}
                          onChange={(e) => setTopic(e.target.value)}
                        >
                          <option value="">من بداية الدرس</option>
                          {lesson.topics.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  {questions?.length ? (
                    <div className="course-offer">
                      <b>هل ترغب في اختبار مستواك قبل متابعة الدراسة؟</b>
                      <p>
                        يساعدنا الاختبار على معرفة مدى إتقانك للدروس السابقة وتخصيص خطتك الدراسية وفق مستواك
                        الحقيقي.
                      </p>
                    </div>
                  ) : (
                    <p>
                      {questions === null
                        ? "نتحقق من توفّر اختبار مناسب…"
                        : "لا يتوفر اختبار موثّق لهذه البداية. يمكنك المتابعة مباشرة."}
                    </p>
                  )}
                </>
              )}
              <details className="course-outline">
                <summary>
                  <CalendarDays size={18} /> وقتك لكل المواد · {weekly} دقيقة أسبوعيًا{" "}
                  <ChevronDown size={16} />
                </summary>
                <Schedule settings={settings} set={setSettings} />
              </details>
              <p>
                {subject.contentCount
                  ? "دروس تفاعلية متاحة في نبراس: " + subject.contentCount + "، وبقية الدروس من كتابك."
                  : "تُجدول الدروس من كتاب الوزارة. المحتوى التفاعلي غير متاح لهذه المادة."}
              </p>
            </>
          )}
        </div>
        {error && (
          <p className="course-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          {page === "saved" || page === "logged" ? (
            <button className="map-primary" onClick={close}>
              عرض خطتي
            </button>
          ) : page === "view" ? (
            nextPath ? (
              <Link className="map-primary" to={nextPath}>
                افتح الدرس <ArrowLeft size={18} />
              </Link>
            ) : (
              <>
                <a className="map-primary" target="_blank" rel="noreferrer" href={bookUrl(subject.id)}>
                  فتح الكتاب
                </a>
                {next && (
                  <button className="map-link" disabled={busy} onClick={() => submit("log")}>
                    درست هذا الدرس من كتابي
                  </button>
                )}
              </>
            )
          ) : page === "quiz" ? (
            <>
              {finish("تقييم وحفظ الخطة", "assess", Object.keys(answers).length !== questions.length)}
              {skip}
              {error && (
                <button className="map-link" onClick={() => setPage("edit")}>
                  تعديل الإعدادات
                </button>
              )}
            </>
          ) : mode === "continue" && !!questions?.length ? (
            <>
              <button className="map-primary" data-testid="start-test" onClick={() => setPage("quiz")}>
                اختبار مستواي
              </button>
              {skip}
            </>
          ) : (
            finish(subject ? "حفظ خطة المادة" : "تحديث الجدول")
          )}
        </footer>
      </div>
    </dialog>
  );
}
