import {useEffectSound} from "../../settings/provider";
import { useEffect, useRef, useState } from "react";
import {usePlace} from "./cursor";
import {PlanStrip} from "../StudyPlan/PlanStrip";
import {useDraft} from "./useDraft";
import { Link,useLocation,useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,

  ListChecks,
  MessageCircle,
  PencilLine,
  Presentation,
  RotateCcw,
  Trophy,
} from "lucide-react";
import {useVoiceLesson} from "../../voice/bridge";
import { bookUrl, nameOf } from "../StudyPlan/course";
import MathText from "../Quizzes/MathText";
import { findLesson, isDone, lessonUrl, subjectUrl } from "./Trail";
import {eventId} from "../../services/eventId";
import RateStudy, {LessonTutor} from "./RateStudy";
import BoardLesson from "../BoardLesson";
import {unavailable} from "../../../shared/boards";
import { PathLink, ReturnLink } from "./PathLinks";

function Resources({ subject, lesson }) {
  const question = "اشرح لي درس " + lesson.label + " في مادة " + nameOf(subject) + " مع مثال من المنهاج.";
  return (
    <div className="lp-resources">
      <Link to={"/settings?section=support&new=1&context="+encodeURIComponent("درس "+lesson.id+" "+lesson.label.replace(/[^\p{L}\d ]/gu," "))}>الإبلاغ عن مشكلة</Link>
      {!lesson.path&&<small>لم تُربط صفحات الكتاب بهذا الدرس بعد.</small>}
      {lesson.path && (
        <PathLink to={lesson.path+(window.location.search.includes("plan=")?window.location.search:"")}>
          <BookOpen size={18} />
          {lesson.path.startsWith("/lesson/") ? "الكتاب التفاعلي" : "الدرس التفاعلي"}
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
  const tone=useEffectSound(),played=useRef(false);
  useEffect(()=>{if(!played.current&&(feedback.correct||passed)){played.current=true;tone(passed?"achievement":"correct")}},[feedback,passed,tone]);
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

  const [params,setParams]=useSearchParams();
  const [reviewPlan,setReviewPlan]=useState(null);
  const [phase, change] = useState(()=>{
    const a=new URLSearchParams(location.search).get("activity");
    if(a==="quiz"&&(!lesson.practice||lesson.board&&!lesson.board.completed&&!isDone(lesson)))return "intro";
    return ["summary","practice","quiz","exam"].includes(a)?a:"intro";
  });
  const route=useLocation();
  useEffect(()=>{
    if(!route.state?.niprasVoice||params.has("plan"))return;
    const target=params.get("activity");
    change(["summary","practice","exam"].includes(target)?target:"intro");
    setFeedback(null);
  },[route.key]);
  useVoiceLesson(lesson,nameOf(subject),unit.name,phase);
  usePlace(true,phase);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState(false);
  const
    stage = useRef(null);
  const session = useRef(null);
  const isQuiz = lesson.questions?.length > 0;
  const [exam,setExam]=useState();
  const actions=[
    ["intro","شاهد الشرح",Presentation,!lesson.board&&unavailable],
    ["practice","تدرّب",PencilLine,!lesson.practiceQuestions?.length&&"لم تُضف تدريبات لهذا الدرس بعد."],
    ["quiz","اختبار الدرس",ListChecks,!isQuiz&&"اختبار هذا الدرس غير متاح حاليًا."],
    ["exam","أسئلة وزارية",ListChecks,!lesson.resources?.exams&&"لم تُضف أسئلة وزارية لهذا الدرس بعد."],
    ["summary","تلخيص الدرس للمراجعة",BookOpen,!lesson.resources?.summary&&"ملخص هذا الدرس غير متاح حاليًا."]
  ];
  const missing=actions.find(([k])=>k===phase)?.[3];
  const ready = lesson.practice && (!lesson.board || lesson.board.completed || isDone(lesson));
  const next = findLesson(subject, subject.nextId);
  const done = isDone(lesson);
  const readingReview = useRef(eventId());
  const [focusKey, requestFocus] = useState(0);

  function pulse(kind) {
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

    if(!params.has("plan")&&params.get("activity")!==kind){
      const next=new URLSearchParams(params);
      next.set("activity",kind);
      setParams(next,{replace:true,preventScrollReset:true});
    }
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
      const params=new URLSearchParams(location.search);
      const result = await save(params.get("step")===body.kind&&params.has("plan")?
        {...body,planId:params.get("plan"),session:Number(params.get("session"))}:body);
      window.dispatchEvent(new Event("nipras:plan-change"));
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
                {missing?<small>غير مضاف</small>:blocked?<small>مقفل · أكمل التدريب{lesson.board&&!lesson.board.completed?" وشرح السبورة":""}</small>:
                  (kind==="intro"&&lesson.board?.completed||kind==="practice"&&lesson.practice||kind==="quiz"&&done)?<Check/>:null}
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
              {lesson.board ? (
                phase==="intro"&&<BoardLesson lesson={lesson} subject={nameOf(subject)} save={save}/>
              ) : (
                <div className="lp-reading">
                  <BookOpen size={42} />
                  <h2>{lesson.label}</h2>
                  <p>
                    {unavailable}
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
              {!lesson.board&&phase==="intro"&&<LessonTutor lesson={lesson} activity="intro"/>}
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
                        ? "أكمل شرح السبورة"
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
