import {useEffectSound} from "../../settings/provider";
import { useEffect, useRef, useState } from "react";
import {usePlace} from "./cursor";
import {PlanStrip} from "../StudyPlan/PlanStrip";
import {useDraft} from "./useDraft";
import { Link,useLocation,useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,

  MessageCircle,
  RotateCcw,
  Trophy,
} from "lucide-react";
import {useVoiceLesson} from "../../voice/bridge";
import { bookUrl, nameOf } from "../StudyPlan/course";
import MathText from "../Quizzes/MathText";
import { findLesson, isDone, lessonUrl, subjectUrl } from "./Trail";
import LessonMenu from "./LessonMenu";
import "./menu.css";
import boardArt from "../../assets/lesson/board.webp";
import bookArt from "../../assets/lesson/book.webp";
import practiceArt from "../../assets/lesson/practice.webp";
import quizArt from "../../assets/lesson/quiz.webp";
import examArt from "../../assets/lesson/exam.webp";
import summaryArt from "../../assets/lesson/summary.webp";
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

const kinds=["intro","summary","practice","quiz","exam"];
// The menu ("") unless the address names an activity, a board part or a plan step.
function activityIn(params,ready){
  const kind=params.get("activity");
  if(kinds.includes(kind)&&(kind!=="quiz"||ready))return kind;
  return params.has("board")||params.has("plan")?"intro":"";
}

export default function Lesson({ lesson, subject, unit, save, request, celebration }) {

  const [params,setParams]=useSearchParams();
  const [reviewPlan,setReviewPlan]=useState(null);
  const ready = lesson.practice && (!lesson.board || lesson.board.completed || isDone(lesson));
  const [phase, change] = useState(()=>activityIn(params,ready));
  const route=useLocation();
  useEffect(()=>{ // the browser's back button and the voice assistant move through the address
    if(params.has("plan"))return;
    change(activityIn(params,ready));
    setFeedback(null);
  },[route.key]);
  useVoiceLesson(lesson,nameOf(subject),unit.name,phase||"menu");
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
  const board=lesson.board;
  const heard=board?Math.round(board.parts.reduce((n,p)=>n+p.cursor,0)/board.parts.reduce((n,p)=>n+p.total,0)*100):0;
  const items=[
    board
      ?{kind:"intro",step:true,title:"شرح السبورة",about:"الأستاذ بشرح الدرس بالصوت وبكتب معك على السبورة.",art:boardArt,
        done:board.completed,progress:heard,state:board.completed?"":heard?heard+"٪":"لم يبدأ",action:board.completed?"أعد الشرح":heard?"تابع الشرح":"ابدأ الشرح"}
      :{kind:"intro",step:true,title:"اقرأ الدرس من الكتاب",about:unavailable,art:bookArt,done:Boolean(lesson.reported),action:"افتح"},
    {kind:"practice",step:true,title:"تدرّب",about:"جرّب بنفسك على الدرس مع شرح الحل.",
      art:practiceArt,soon:!lesson.practiceQuestions?.length,done:Boolean(lesson.practice),action:"افتح التدريب"},
    {kind:"quiz",step:true,title:"اختبار الدرس",about:isQuiz?"درجة النجاح "+lesson.pass+"٪":"اختبار قصير على الدرس",art:quizArt,soon:!isQuiz,
      locked:isQuiz&&!ready&&"أكمل التدريب"+(board&&!board.completed?" وشرح السبورة":"")+" أولًا",
      done:isQuiz&&isDone(lesson),state:lesson.score!=null?lesson.score+"٪":"",action:"ابدأ الاختبار"},
    {kind:"exam",title:"أسئلة وزارية",about:"أسئلة من امتحانات الوزارة على هذا الدرس.",art:examArt,soon:!lesson.resources?.exams,action:"افتح الأسئلة"},
    {kind:"summary",title:"تلخيص الدرس",about:"مراجعة سريعة للقوانين والأفكار.",art:summaryArt,soon:!lesson.resources?.summary,action:"افتح التلخيص"},
  ];
  const open=items.find(item=>item.kind===phase);
  const missing=phase&&phase!=="intro"&&open.soon&&open.title+" · قريبًا";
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

    if(!params.has("plan")&&kind!==phase){
      const next=new URLSearchParams({lesson:lesson.id});
      if(kind)next.set("activity",kind);
      // Activities replace each other, so "back" always returns to the lesson menu.
      const parents=route.state?.pathParents||[];
      setParams(next,{replace:!!phase,preventScrollReset:true,
        state:{pathParents:phase?parents:[route.pathname+route.search,...parents].slice(0,2)}});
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

  const menuLink=className=>params.has("plan")
    ?<button type="button" className={className} onClick={()=>choose("")}><ArrowRight size={18}/>أنشطة الدرس</button>
    :<ReturnLink className={className} to={lessonUrl(lesson.id)}><ArrowRight size={18}/>أنشطة الدرس</ReturnLink>;
  const afterBoard=!lesson.practice&&isQuiz?{label:"تدرّب على الدرس",open:()=>choose("practice")}
    :isQuiz&&ready?{label:"اختبار الدرس",open:()=>choose("quiz")}:null;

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
        <section className={phase?"lp-stage":"lp-menu"} ref={stage} tabIndex={-1} aria-label={open?.title||"أنشطة الدرس"}>
            {phase&&menuLink("lm-back")}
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
            {!phase&&<LessonMenu items={items} busy={busy} onOpen={choose}>
              <div className="lm-more"><h2>كتب ومساعدة</h2><Resources {...{ lesson, subject }} /></div>
            </LessonMenu>}
            {phase==="intro"&&<div>
              {lesson.board ? (
                <BoardLesson lesson={lesson} subject={nameOf(subject)} save={save} back={menuLink("board-back")} next={afterBoard}/>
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
              {!lesson.board&&<><LessonTutor lesson={lesson} activity="intro"/><Recall pulse={pulse} /></>}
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
            </div>}
            {lesson.board&&phase==="summary"&&<Recall pulse={pulse} />}
            {missing&&<div className="lp-missing" role="status">{missing}</div>}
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
    </article>
  );
}
