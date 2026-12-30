import {useEffectSound} from "../../settings/provider";
import {Link as SupportLink} from "react-router-dom";
import {useContext} from "react";
import {Places,useRemember} from "./cursor";
import QuizMath from "../Quizzes/MathText";
import "../Quizzes/quizzes.css";
import MathMenu from "../AITutor/components/MathMenu";
import RichMathInput from "../AITutor/components/RichMathInput";
import "../AITutor/tutor.css";
import {useDraft} from "./useDraft";
import {useEffect,useRef,useState} from "react";
import {useTutorChat} from "../../hooks/useTutorChat";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {eventId} from "../../services/eventId";
import MathText from "../AITutor/components/MathText";
import "./rate.css";

const math = text => <MathText text={text}/>;
const source = page => import.meta.env.BASE_URL+"study/rate/page-"+String(page).padStart(2,"0")+".jpg";

export function LessonTutor({lesson,activity,number,event,context}){
  const title={intro:"قراءة الدرس",practice:"التدريب",quiz:"اختبار الدرس",exam:"سؤال وزاري "+(number%1000),board:"شرح السبورة",summary:"تلخيص الدرس"}[activity];
  const {state,send,stop}=useTutorChat({autoOpen:false,title:lesson.label+" · "+title});
  const [text,setText]=useState(""),[pending,setPending]=useState(false);
  const [expanded,setExpanded]=useState(()=>window.matchMedia("(min-width: 1180px)").matches);
  const feed=useRef(null);
  const busy=pending||state.phase==="streaming";
  useEffect(()=>{feed.current.scrollTop=feed.current.scrollHeight},[state.messages]);
  async function ask(e){
    e.preventDefault();
    if(busy||!text.trim())return;
    setPending(true);
    const content=text;
    setText("");
    try{
      if(["exam","summary"].includes(activity))
        await send(content,{studyContext:{lessonId:lesson.id,activity,number,eventId:event}});
      else await send([lesson.subject,lesson.unit,lesson.label,title,context,content].filter(Boolean).join(" · "));
    }
    finally{setPending(false)}
  }
  return <details className="rate-tutor" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
    <summary>المعلّم الذكي · {title}</summary>
    <p>{activity==="exam"&&!event?"اطلب تلميحًا يساعدك بالخطوة التالية.":"اسأل عن الفكرة أو إحدى الخطوات."}</p>
    <div ref={feed} className="rate-feed" aria-live="polite">
      {state.messages.map(m=><div key={m.id} className={m.role==="user"?"rate-mine":""}>{math(m.content||m.errorMessage||"…")}</div>)}
    </div>
    {state.error&&<p role="alert">{state.error}</p>}
    <form onSubmit={ask}>
      <textarea rows={2} maxLength={1000} aria-label="رسالتك للمعلّم" placeholder="اكتب سؤالك…" value={text} onChange={e=>setText(e.target.value)}/>
      {busy?<button type="button" className="lp-btn" onClick={stop}>إيقاف الإجابة</button>:<button disabled={!text.trim()} className="lp-btn">إرسال</button>}
    </form>
  </details>
}

function Summary({done,finish,busy}){
  return <section>
    <h2>تلخيص الدرس للمراجعة</h2>
    <h3>١. ما الذي تغيّر؟</h3>
    <p>الرمز Δ يعني التغيّر. اطرح القيمة الأولى من القيمة الأخيرة، وحافظ على الترتيب نفسه في البسط والمقام.</p>
    <p>{math(String.raw`$$\Delta س=س_2-س_1 \qquad \Delta ص=ص_2-ص_1$$`)}</p>
    <p>إذا كانت ص تساوي ق(س)، احسب صورة كل طرف أولًا.</p>
    {math(String.raw`$$\Delta ق=ق(س_2)-ق(س_1)$$`)}
    <h3>٢. متوسط التغيّر بين نقطتين</h3>
    <p>اقسم التغيّر الرأسي على التغيّر الأفقي. لازم تكون قيمتا س مختلفتين.</p>
    {math(String.raw`$$\frac{\Delta ص}{\Delta س}=\frac{ص_2-ص_1}{س_2-س_1}$$`)}
    <h3>٣. إذا أُعطيت الاقتران</h3>
    <p>عوّض طرفي الفترة في الاقتران، ثم اطرح واقسم على طول الفترة.</p>
    {math(String.raw`$$\frac{\Delta ق}{\Delta س}=\frac{ق(س_2)-ق(س_1)}{س_2-س_1}$$`)}
    <h3>٤. ميل القاطع</h3>
    <p>المستقيم الواصل بين النقطتين على منحنى الاقتران هو القاطع. ميله يساوي متوسط التغيّر على الفترة.</p>
    <a href={source(2)} target="_blank" rel="noreferrer">صورة التلخيص · ص ٢</a>
    <button className="lp-btn" disabled={busy||done} onClick={finish}>{done?"✓ أنهيت الملخص":"أنهيت مراجعة الملخص"}</button>
  </section>
}

function Fragment({item}){
  const dialog=useRef(null);
  const src=import.meta.env.BASE_URL+(item.figure||"study/ministerial/"+item.image);
  return <>
    <button type="button" className="rate-source" onClick={()=>dialog.current.showModal()}>
      <img src={src} alt={item.figureText||item.prompt}/>تكبير السؤال ⤢
    </button>
    <dialog ref={dialog} className="rate-zoom">
      <button className="lp-btn" onClick={()=>dialog.current.close()}>إغلاق ×</button>
      <div><img src={src} alt={item.figureText||item.prompt}/></div>
    </dialog>
  </>;
}
function Question({lesson,planId,numbers,question:q,history,request,reload,select,wrong}){
  const input=useRef(null);
  const tone=useEffectSound();
  const [answer,setAnswer,clearDraft,id]=useDraft("rate"+(planId||"")+"-"+q.number,""),[result,setResult]=useState(null);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);

  async function submit(){
    if(busy||!answer.trim()||result)return;
    setBusy(true);setError("");
    try{
      const response=await request("/rate",{lessonId:lesson.id,number:q.number,answer,planId,eventId:id.current});
      if(response.result.correct)tone("correct");select(q.number);clearDraft();setResult(response.result);reload();window.dispatchEvent(new Event("nipras:plan-change"));
    }catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  return <div className="rate-columns">
    <section>
      <h2>{q.number>=1100000&&!q.exam.startsWith("وزاري")?"تدريب إضافي":"أسئلة وزارية"}</h2>
      <SupportLink to={"/settings?section=support&new=1&context="+encodeURIComponent("درس "+lesson.id+" سؤال "+q.number)}>الإبلاغ عن السؤال</SupportLink>
      <label>السؤال <select disabled={busy} value={q.number} onChange={e=>select(Number(e.target.value))}>
        {numbers.map((n,i)=><option key={n} value={n}>سؤال {i+1} {history[n]?" · تمت المحاولة":""}</option>)}
      </select></label>
      <details><summary>قائمة الأسئلة · {numbers.indexOf(q.number)+1} / {numbers.length}</summary>
        <div className="question-grid">{numbers.map((n,i)=><button key={n} disabled={busy} aria-current={n===q.number?"step":undefined} onClick={()=>select(n)}>{i+1}{history[n]?" ✓":""}</button>)}</div>
      </details>
      <p>{q.exam} {q.page!=null&&"· ص "+(q.image?q.page:q.page+5)} · سؤال {q.original||q.number}</p>
      {q.image?<Fragment item={q}/>:<h3>{q.legacy?<QuizMath>{q.prompt}</QuizMath>:math(q.prompt)}</h3>}
      {q.figure&&<Fragment item={q}/>}
      <fieldset disabled={busy||!!result}>
        {q.options.length?q.options.map((o,i)=><label key={i}>
          <input type="radio" name="rate-option" checked={answer==="أبجد"[i]} onChange={()=>setAnswer("أبجد"[i])}/>
          {"أبجد"[i]} {!q.image&&(q.legacy?<QuizMath>{o}</QuizMath>:math("$"+o+"$"))}
        </label>):<div className="tutor-composer-shell">
          <MathMenu disabled={busy||!!result} onInsert={t=>input.current.insertTemplate(t)}/>
          <RichMathInput ref={input} label="إجابتك وخطوات الحل" placeholder="اكتب خطواتك والنتيجة…" value={answer} maxLength={2000} disabled={busy||!!result} onSubmit={()=>{}} onChange={setAnswer}/>
        </div>}
      </fieldset>
      {!result&&<button className="lp-btn" disabled={!answer.trim()||busy} onClick={submit}>{busy?"جارٍ الحفظ…":"اعتماد الإجابة"}</button>}
      {error&&<p role="alert">{error}</p>}
      {result&&<div className="rate-result" role="status">
        <h3>{result.correct===null?"تم تسجيل المحاولة دون تصحيح آلي":result.correct?"إجابة صحيحة":"إجابة غير صحيحة"}</h3>
        {q.legacy?<><p>{result.sourceKey?<QuizMath>{result.sourceKey}</QuizMath>:"لا يتوفر مفتاح موثوق."}</p>{result.note&&<QuizMath>{result.note}</QuizMath>}</>:result.number===22&&!q.image?<p>المصدر يطلب الإجابة بنفسك.</p>:result.answerImage?<div>مفتاح الإجابة · ص {result.keyPage}<img style={{display:"block",maxWidth:"100%"}} src={"data:image/png;base64,"+result.answerImage} alt="الإجابة المختصرة من المصدر"/></div>:result.sourceKey?<p>مفتاح الإجابة · ص {q.image?result.keyPage:207} · <bdi>{result.sourceKey}</bdi></p>:<p>لا يتوفر مفتاح موثوق لهذا السؤال حاليًا.</p>}
        {(result.lines||result.alternate?.lines)?.map((line,i)=><p key={i}><QuizMath>{line}</QuizMath></p>)}
        {result.alternate?.note&&<QuizMath>{result.alternate.note}</QuizMath>}
        {result.preparedSolution?<><h3>حل نموذجي من إعداد نبراس</h3>
        {result.preparedSolution.split(". ").map((line,i)=><p key={i}>{i+1}. {math(line)}</p>)}</>:!result.lines&&<p>لا يتوفر حل تفصيلي متحقق منه.</p>}
        <button className="lp-btn" onClick={()=>{id.current=eventId();setResult(null);setAnswer("")}}>محاولة جديدة</button>
      </div>}
      <div className="rate-nav">
        <button disabled={busy||q.number===numbers[0]} onClick={()=>select(numbers[numbers.indexOf(q.number)-1])}>السابق</button>
        {wrong&&<button disabled={busy} onClick={()=>select(wrong)}>مراجعة خطأ سابق</button>}
        <button disabled={busy||q.number===numbers.at(-1)} onClick={()=>select(numbers[numbers.indexOf(q.number)+1])}>التالي</button>
      </div>
    </section>
    <LessonTutor lesson={lesson} key={q.number} activity="exam" number={q.number} event={result?id.current:undefined}/>
  </div>
}

export default function RateStudy({lesson,planId,group,phase,reviewPlan,additional=false,initialFilter=""}){
  const [extra,toggle]=useState(false);
  const {data,request,reload,error}=useSelectedStudy("/rate?lessonId="+encodeURIComponent(lesson.id)+(additional?"&additional=1":"")+(planId&&!extra?"&planId="+encodeURIComponent(planId):""));
  const remember=useRemember(),places=useContext(Places);
  const key="question-"+(planId||"")+"-"+lesson.id+(additional?"-extra":"");
  const [filters,filter]=useState(()=>initialFilter?{status:initialFilter}:places["study:"+key+"-filters"]||{});
  useEffect(()=>{
    if(initialFilter||phase!=="exam")return;
    places["study:"+key+"-filters"]=filters;
    const timer=setTimeout(()=>remember(key+"-filters",filters),500);
    return ()=>clearTimeout(timer);
  },[filters,initialFilter,phase,key,remember,places]);

  const [number,setNumber]=useState(places["study:"+key]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  function select(n){setNumber(n);places["study:"+key]=n;remember(key,n)}
  async function finish(){
    if(busy)return;
    setBusy(true);
    try{await request("/rate",{number:0,finished:true,reviewPlan,eventId:eventId()});window.dispatchEvent(new Event("nipras:plan-change"));setMessage("");reload()}
    catch(e){setMessage(e.message)}
    finally{setBusy(false)}
  }
  if(error)return <button onClick={reload}>{error} · إعادة المحاولة</button>;
  if(!data)return <p>نستعيد أنشطتك…</p>;
  const fields={status:"حالة السؤال",year:"السنة",cycle:"الدورة",type:"نوع السؤال"};
  const items=data.questions.map(q=>({...q,year:String(q.year||q.exam.match(/[0-9]{4}/)?.[0]||""),cycle:q.cycle??q.exam.replace(/[0-9]{4}/,"").trim(),type:q.options.length?"اختيار من متعدد":"مقالي"}));
  const all=items.map(q=>q.number);
  if(phase==="exam"&&group?.some(n=>!all.includes(n)))return <p role="alert">سؤال غير متاح. ارجع إلى خطتك واختر «إصلاح الأسئلة غير المتاحة».</p>;
  const pool=group?(extra?all.filter(n=>!group.includes(n)):group):all;
  const byId=new Map(items.map(q=>[q.number,q]));
  const numbers=pool.filter(n=>Object.entries(filters).every(([k,v])=>!v||(k==="status"?(v==="غير محلولة"?!data.history[n]:data.history[n]?.missed):byId.get(n)?.[k]===v)));
  const current=numbers.includes(number)?number:numbers.find(n=>!data.history[n])??numbers[0];
  const answered=numbers.filter(n=>data.history[n]).length;
  const wrong=data.questions.find(q=>numbers.includes(q.number)&&q.number!==current&&data.history[q.number]?.last.correct===false)?.number;
  return <div className="rate-study">
    {message&&<p role="alert">{message}</p>}
    {phase==="summary"?<div className="rate-columns"><Summary done={reviewPlan?false:data.summary} finish={finish} busy={busy}/><LessonTutor lesson={lesson} activity="summary"/></div>:
      <>{group&&!additional&&<button className="lp-btn" onClick={()=>{toggle(!extra);filter({});setNumber(null)}}>{extra?"العودة إلى مجموعة الجلسة":"تدريب إضافي من البنك"}</button>}
      <h2>{lesson.label} · {pool.length} سؤالًا</h2>
      <div className="rate-filters">{Object.entries(fields).map(([k,label])=>{
        const values=k==="status"?["غير محلولة","أخطأت فيها سابقًا"]:[...new Set(items.filter(q=>pool.includes(q.number)).map(q=>q[k]).filter(Boolean))];
        return values.length>0&&<label key={k}>{label}<select value={filters[k]||""} onChange={e=>{filter({...filters,[k]:e.target.value});setNumber(null)}}>
          <option value="">الكل</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>;
      })}</div>
      <p>{group&&!extra?"مجموعة الجلسة":"بنك الأسئلة"} · أجبت عن {answered} من {numbers.length} · المتبقي {numbers.length-answered}</p>
      {!numbers.length?<p>لا توجد أسئلة مطابقة.</p>:<Question planId={extra?undefined:planId} lesson={lesson} numbers={numbers} key={String(extra)+current} question={data.questions.find(q=>q.number===current)} history={data.history} {...{request,reload,select,wrong}}/>}</>}
  </div>
}
