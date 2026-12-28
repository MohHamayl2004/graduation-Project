import { useEffect, useRef, useState } from "react";
import {PlanStrip} from "../StudyPlan/PlanStrip";
import {useDraft} from "./useDraft";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CirclePlay,
  ListChecks,
  MessageCircle,
  PencilLine,
  Presentation,
  RotateCcw,
  Trophy,
} from "lucide-react";
import { ministryLessons, ministryUrl } from "../../data/quizzes/ministryUnitOne";
import { bookUrl, nameOf } from "../StudyPlan/course";
import MathText from "../Quizzes/MathText";
import { findLesson, isDone, lessonUrl, subjectUrl } from "./Trail";
import {eventId} from "../../services/eventId";
import RateStudy, {LessonTutor} from "./RateStudy";
import Player from "./Player";
import { PathLink, ReturnLink } from "./PathLinks";

function Resources({ subject, lesson }) {
  const question = "اشرح لي درس " + lesson.label + " في مادة " + nameOf(subject) + " مع مثال من المنهاج.";
  const exams = ministryLessons.find((l) => l.sets[0].studyLessonId === lesson.id);
  return (
    <div className="lp-resources">
      {!lesson.path&&<small>لم تُربط صفحات الكتاب بهذا الدرس بعد.</small>}
      {lesson.path && (
        <PathLink to={lesson.path+(window.location.search.includes("plan=")?window.location.search:"")}>
          <BookOpen size={18} />
          {lesson.path.startsWith("/lesson/") ? "الكتاب التفاعلي" : "الدرس التفاعلي"}
        </PathLink>
      )}
      {exams && (
        <PathLink to={ministryUrl(exams.lesson)}>
          <ListChecks size={18} />
          أسئلة وزارية سابقة
        </PathLink>
      )}
      <a href={bookUrl(subject.id)} target="_blank" rel="noreferrer">
        <ArrowUpRight size={18} />
        كتاب الوزارة
      </a>
      <Link to="/ai-tutor" state={{ lessonQuestion: question }}>
        <MessageCircle size={18} />
        اسأل المعلّم عن الدرس
      </Link>
    </div>
  );
}

function Recall({ pulse }) {
  const [count, setCount] = useState(0);
  return (
    <details className="lp-notice">
      <summary>مراجعة نشطة · ماذا تتذكّر؟</summary>
      <label>
        أغلق الكتاب واكتب الفكرة الأساسية ومثالًا، ثم قارن إجابتك بالدرس.
        <textarea
          className="w-full rounded-xl border p-3"
          rows={4}
          maxLength={2400}
          onChange={(event) => {
            setCount(event.target.value.length);
            if (event.nativeEvent.isTrusted && event.nativeEvent.inputType === "insertText")
              pulse("revision");
          }}
        />
      </label>
      <small>{count} حرفًا · مسوّدة مؤقتة لا تُرسل إلى الخادم ولا تمنح نقاطًا.</small>
    </details>
  );
}

function Assessment({ kind, lesson, pulse, onSave, busy }) {
  const questions = kind === "quiz" ? lesson.questions : lesson.practiceQuestions;
  const [answers,setAnswers,clearDraft,attempt] = useDraft(lesson.id+kind,{});

  const count = Object.keys(answers).length;
  return (
    <form
      className="lp-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && count === questions.length) {
          if (event.nativeEvent.isTrusted) pulse(kind);
          attempt.current ??= crypto.randomUUID();
          onSave({ kind, answers, attemptId: attempt.current }).then(ok=>{if(ok)clearDraft()});
        }
      }}
    >
      <h2>{kind === "quiz" ? "اختبار الدرس" : "تدرّب على الدرس"}</h2>
      <p>
        أجبت عن {count} من {questions.length}
        {kind === "quiz" ? " · درجة النجاح " + lesson.pass + "٪" : ""}
      </p>
      {questions.map((q, i) => (
        <fieldset key={q.id} disabled={busy}>
          <legend>
            {i + 1}. <MathText>{q.text}</MathText>
          </legend>
          <div className="lp-choices">
            {q.choices.map((text, j) => (
              <label key={j}>
                <input
                  type="radio"
                  data-testid={"path-answer-" + i + "-" + j}
                  name={q.id}
                  value={j}
                  required
                  checked={answers[q.id] === j}
                  onChange={(event) => {
                    setAnswers((prev) => ({ ...prev, [q.id]: j }));
                    if (event.nativeEvent.isTrusted) pulse(kind);
                  }}
                />
                <MathText>{text}</MathText>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button className="lp-btn" data-testid="path-submit" disabled={busy || count !== questions.length}>
        {busy ? "جارٍ التصحيح…" : kind === "quiz" ? "تسليم الاختبار" : "تحقّق من إجاباتي"}
        <Check size={17} />
      </button>
    </form>
  );
}

function Feedback({ kind, feedback, lesson, retry }) {
  const quiz = kind === "quiz";
  const passed = quiz && feedback.score >= lesson.pass;
  return (
    <div className="lp-result" data-testid="path-feedback">
      <h2>{quiz ? (passed ? "اجتزت الاختبار" : "راجع الحلول وأعِد المحاولة") : "نتيجة التدريب"}</h2>
      <p role="status">
        إجابات صحيحة {feedback.correct} من {feedback.total} · {feedback.score}٪
      </p>
      {!passed && quiz && <p>درجة النجاح {lesson.pass}٪. احتفظنا بأفضل نتيجة لك.</p>}
      {feedback.explanations?.some(Boolean) && (
        <details open={!passed}>
          <summary>شرح الحلول</summary>
          <ol>
            {feedback.explanations.map((text, i) => (
              <li key={i}>
                <MathText>{text || "لا يتوفّر شرح إضافي لهذا السؤال."}</MathText>
              </li>
            ))}
          </ol>
        </details>
      )}
      <button className="lp-subtle" onClick={retry}>
        <RotateCcw size={16} />
        إعادة المحاولة
      </button>
    </div>
  );
}

export default function Lesson({ lesson, subject, unit, save, request, celebration }) {

  const [reviewPlan,setReviewPlan]=useState(null);
  const [phase, change] = useState("intro");
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState(false);
  const player = useRef(null),
    stage = useRef(null);
  const session = useRef(null);
  const isQuiz = lesson.questions?.length > 0;
  const [exam,setExam]=useState();
  const actions=[
    ["intro","شاهد الشرح",CirclePlay,!lesson.video&&"لم يُضف فيديو شرح لهذا الدرس بعد."],
    ["practice","تدرّب",PencilLine,!lesson.practiceQuestions?.length&&"لم تُضف تدريبات لهذا الدرس بعد."],
    ["quiz","اختبار الدرس",ListChecks,!isQuiz&&"اختبار هذا الدرس غير متاح حاليًا."],
    ["exam","أسئلة وزارية",ListChecks,!lesson.resources?.exams&&"لم تُضف أسئلة وزارية لهذا الدرس بعد."],
    ["summary","تلخيص الدرس للمراجعة",BookOpen,!lesson.resources?.summary&&"ملخص هذا الدرس غير متاح حاليًا."]
  ];
  const missing=actions.find(([k])=>k===phase)?.[3];
  const ready = lesson.practice && (!lesson.video || lesson.video.completed);
  const next = findLesson(subject, subject.nextId);
  const done = isDone(lesson);
  const readingReview = useRef(eventId());
  const [focusKey, requestFocus] = useState(0);

  function pulse(kind, position) {
    if (document.hidden || !document.hasFocus()) return;
    const track = (session.current ??= { id: crypto.randomUUID(), seq: 0 });
    const now = performance.now();
    if (track.kind === kind && now - track.last < 3000) return;
    track.last = now;
    track.kind = kind;
    request("/activity/pulse", {
      method: "POST",
      body: JSON.stringify({
        lessonId: lesson.id,
        kind,
        sessionId: track.id,
        seq: ++track.seq,
        ...(kind === "video" && { position: Math.min(position, lesson.video.duration) }),
      }),
    })
      .then(({ credited }) => {
        setSyncError(false);
        if (credited > 0) window.dispatchEvent(new Event("nipras:learning"));
      })
      .catch(() => setSyncError(true));
  }
  function choose(kind) {
    if (busy) return;
    player.current?.pause();
    change(kind);
    setFeedback(null);
    setError("");
    requestFocus((n) => n + 1);
  }
  useEffect(() => {
    if (focusKey > 0) {
      stage.current?.focus({ preventScroll: true });
      stage.current?.scrollIntoView({ block: "start" });
    }
  }, [focusKey]);
  async function submit(body) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await save(body);
      setFeedback(result.feedback);
      requestFocus((n) => n + 1);return true;
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="lp-lesson">
      <PlanStrip setExam={setExam} activePhase={phase} setReviewPlan={setReviewPlan} lessonId={lesson.id} onPhase={kind=>choose(kind==="quiz"&&!ready||!isQuiz&&["quiz","practice"].includes(kind)?"intro":kind)}/>
      <header className="lp-lesson-title">
        <small>
          {nameOf(subject)} · {unit.name}
        </small>
        <h1>{lesson.label}</h1>
        {lesson.score != null && <p>أفضل نتيجة في الاختبار {lesson.score}٪</p>}
      </header>
        <div className="lp-layout">
          <aside className="lp-steps">
            <h2>أنشطة الدرس</h2>
            {actions.map(([kind,title,Icon,missing])=>{
              const blocked=kind==="quiz"&&!missing&&!ready;
              return <button key={kind} aria-pressed={phase===kind} disabled={busy||blocked}
                data-testid={"path-"+kind} data-missing={missing||undefined} onClick={()=>choose(kind)}>
                <Icon/>{title}
                {missing?<small>غير مضاف</small>:blocked?<small>مقفل · أكمل التدريب{lesson.video&&!lesson.video.completed?" والمشاهدة":""}</small>:
                  (kind==="intro"&&lesson.video?.completed||kind==="practice"&&lesson.practice||kind==="quiz"&&done)?<Check/>:null}
              </button>
            })}
            {isQuiz&&ready&&<small>درجة النجاح {lesson.pass}٪</small>}
            <Resources {...{ lesson, subject }} />
          </aside>
          <section className="lp-stage" ref={stage} tabIndex={-1} aria-label="نشاط الدرس">
            {celebration && (
              <div className="lp-celebrate" role="status">
                <Trophy size={24} />
                {celebration}
              </div>
            )}
            {lesson.weak && (
              <p className="lp-notice">
                يحتاج هذا الدرس إلى مراجعة. استعن بالكتاب أو اسأل المعلّم قبل المحاولة.
              </p>
            )}
            <div hidden={phase !== "intro"}>
              {lesson.id === "math-u1-l1" && (
                <div className="lp-board">
                  <Presentation size={30} />
                  <div><strong>شرح السبورة · الجزء الأول</strong><small>حصة بالصوت، والأستاذ بكتب وبسألك خطوة خطوة.</small></div>
                  <PathLink className="lp-btn" to="/interactive/board/1-1-p1">ابدأ الحصة<ArrowLeft size={17} /></PathLink>
                </div>
              )}
              {lesson.video ? (
                <div className="rate-columns">
                  <Player {...{ player, save, pulse }} video={lesson.video} label={lesson.label} />
                  {phase==="intro" && <LessonTutor lesson={lesson} activity="video" />}
                </div>
              ) : (
                <div className="lp-reading">
                  <BookOpen size={42} />
                  <h2>{lesson.label}</h2>
                  <p>
                    لم يُضف فيديو شرح لهذا الدرس بعد.
                  </p>
                  {lesson.path ? (
                    <PathLink className="lp-btn" to={lesson.path+(window.location.search.includes("plan=")?window.location.search:"")}>
                      {lesson.path.startsWith("/lesson/") ? "افتح الكتاب التفاعلي" : "افتح الدرس"}
                    </PathLink>
                  ) : (
                    <a className="lp-btn" href={bookUrl(subject.id)} target="_blank" rel="noreferrer">
                      افتح الكتاب <ArrowUpRight size={18} />
                    </a>
                  )}
                </div>
              )}
              {!lesson.video&&phase==="intro"&&<LessonTutor lesson={lesson} activity="intro"/>}
              <Recall pulse={pulse} />
              {!isQuiz && (
                <div className="lp-notice">
                  <p>
                    لا يتوفّر اختبار لهذا الدرس. تُسجَّل القراءة حسب إفادتك دون منح نقاط أو إثبات الإتقان.
                  </p>
                  {lesson.reported ? (
                    <>
                      <strong>سجّلت قراءة هذا الدرس</strong>
                      <p>استرجع الملخص وحل أسئلة الكتاب وراجع أخطاءك. مراجعاتك المسجّلة · {lesson.readingReviews || 0}</p>
                      <button className="lp-btn" disabled={busy} onClick={()=>submit({kind:"reviewReading",attemptId:readingReview.current})}>أنهيت مراجعة الدرس</button>
                    </>
                  ) : (
                    <button
                      className="lp-btn"
                      data-testid="path-reading"
                      disabled={busy}
                      onClick={() => submit({ kind: "reading" })}
                    >
                      أنهيت قراءة الدرس
                    </button>
                  )}
                </div>
              )}
            </div>
            {missing&&phase!=="intro"&&<div className="lp-missing" role="status">{missing}</div>}
            {!missing && ["summary","exam"].includes(phase) && <RateStudy key={phase+JSON.stringify(exam)} lesson={lesson} group={exam?.numbers} planId={exam?.planId} reviewPlan={reviewPlan} phase={phase}/>}
            {!missing&&["quiz","practice"].includes(phase) && <div className="rate-columns"><div>{feedback ? (
                <Feedback {...{ lesson, feedback }} kind={phase} retry={() => choose(phase)} />
              ) : (
                <Assessment key={phase} kind={phase} {...{ lesson, pulse, busy }} onSave={submit} />
              )}</div><LessonTutor key={phase} lesson={lesson} activity={phase}/></div>}
            {error && <p role="alert">{error}</p>}
            {syncError && <p role="alert">تعذّر تسجيل وقت الدراسة. تفقّد اتصالك.</p>}
            <footer>
              {done && next && next.id !== lesson.id ? (
                <Link className="lp-btn" data-testid="path-next" to={lessonUrl(next.id)}>
                  الدرس التالي · {next.label}
                  <ArrowLeft size={17} />
                </Link>
              ) : done ? (
                <ReturnLink className="lp-btn" to={subjectUrl(subject.id)} focus={lesson.id}>
                  العودة إلى مسار {nameOf(subject)}
                </ReturnLink>
              ) : (
                isQuiz &&
                (phase === "intro" || (phase === "practice" && feedback)) && (
                  <button
                    className="lp-btn"
                    onClick={() =>
                      choose(ready ? "quiz" : lesson.practice && phase === "practice" ? "intro" : "practice")
                    }
                  >
                    {ready
                      ? "ابدأ الاختبار"
                      : lesson.practice && phase === "practice"
                        ? "أكمل مشاهدة الدرس"
                        : "ابدأ التدريب"}
                    <ArrowLeft size={17} />
                  </button>
                )
              )}
            </footer>
          </section>
        </div>
    </article>
  );
}
