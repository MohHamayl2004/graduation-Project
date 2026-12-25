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

export function LessonTutor({lesson,activity,number,event}){
  const title={intro:"قراءة الدرس",practice:"التدريب",quiz:"اختبار الدرس",exam:"سؤال وزاري "+(number%1000),video:"فيديو الشرح",summary:"تلخيص الدرس"}[activity];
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
      if(["exam","summary"].includes(activity)||activity==="video"&&lesson.id==="math-u1-l1")
        await send(content,{studyContext:{lessonId:lesson.id,activity,number,eventId:event}});
      else await send([lesson.subject,lesson.unit,lesson.label,title,content].filter(Boolean).join(" · "));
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
  const src=import.meta.env.BASE_URL+"study/ministerial/"+item.image;
  return <>
    <button type="button" className="rate-source" onClick={()=>dialog.current.showModal()}>
      <img src={src} alt={item.prompt}/>تكبير السؤال ⤢
    </button>
    <dialog ref={dialog} className="rate-zoom">
      <button className="lp-btn" onClick={()=>dialog.current.close()}>إغلاق ×</button>
      <div><img src={src} alt={item.prompt}/></div>
    </dialog>
  </>;
}
function Question({lesson,planId,numbers,question:q,history,request,reload,select,wrong}){
  const input=useRef(null);
  const [answer,setAnswer,clearDraft,id]=useDraft("rate"+(planId||"")+"-"+q.number,""),[result,setResult]=useState(null);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);

  async function submit(){
    if(busy||!answer.trim()||result)return;
    setBusy(true);setError("");
    try{
      const response=await request("/rate",{lessonId:lesson.id,number:q.number,answer,planId,eventId:id.current});
      select(q.number);clearDraft();setResult(response.result);reload();window.dispatchEvent(new Event("nipras:plan-change"));
    }catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  return <div className="rate-columns">
    <section>
      <h2>أسئلة وزارية</h2>
      <label>السؤال <select disabled={busy} value={q.number} onChange={e=>select(Number(e.target.value))}>
        {numbers.map(n=><option key={n} value={n}>سؤال {n%1000} {history[n]?" · تمت المحاولة":""}</option>)}
      </select></label>
      <p>{q.exam} · ص {q.image?q.page:q.page+5} · سؤال {q.original||q.number}</p>
      {q.image?<Fragment item={q}/>:<h3>{math(q.prompt)}</h3>}
      <fieldset disabled={busy||!!result}>
        {q.options.length?q.options.map((o,i)=><label key={i}>
          <input type="radio" name="rate-option" checked={answer==="أبجد"[i]} onChange={()=>setAnswer("أبجد"[i])}/>
          {"أبجد"[i]} {!q.image&&math("$"+o+"$")}
        </label>):<div className="tutor-composer-shell">
          <MathMenu disabled={busy||!!result} onInsert={t=>input.current.insertTemplate(t)}/>
          <RichMathInput ref={input} label="إجابتك وخطوات الحل" placeholder="اكتب خطواتك والنتيجة…" value={answer} maxLength={2000} disabled={busy||!!result} onSubmit={()=>{}} onChange={setAnswer}/>
        </div>}
      </fieldset>
      {!result&&<button className="lp-btn" disabled={!answer.trim()||busy} onClick={submit}>{busy?"جارٍ الحفظ…":"اعتماد الإجابة"}</button>}
      {error&&<p role="alert">{error}</p>}
      {result&&<div className="rate-result" role="status">
        <h3>{result.correct===null?"تم تسجيل المحاولة دون تصحيح آلي":result.correct?"إجابة صحيحة":"إجابة غير صحيحة"}</h3>
        {result.number===22&&!q.image?<p>المصدر يطلب الإجابة بنفسك.</p>:result.answerImage?<div>مفتاح الإجابة · ص {result.keyPage}<img style={{display:"block",maxWidth:"100%"}} src={"data:image/png;base64,"+result.answerImage} alt="الإجابة المختصرة من المصدر"/></div>:result.sourceKey?<p>مفتاح الإجابة · ص {q.image?result.keyPage:207} · <bdi>{result.sourceKey}</bdi></p>:<p>لا يتوفر مفتاح موثوق لهذا السؤال حاليًا.</p>}
        {result.preparedSolution?<><h3>حل نموذجي من إعداد نبراس</h3>
        {result.preparedSolution.split(". ").map((line,i)=><p key={i}>{i+1}. {math(line)}</p>)}</>:<p>لا يتوفر حل تفصيلي متحقق منه.</p>}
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

export default function RateStudy({lesson,planId,group,phase,reviewPlan}){
  const [extra,toggle]=useState(false);
  const {data,request,reload,error}=useSelectedStudy("/rate?lessonId="+encodeURIComponent(lesson.id)+(planId&&!extra?"&planId="+encodeURIComponent(planId):""));
  const [filters,filter]=useState({});

  const [number,select]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  async function finish(){
    if(busy)return;
    setBusy(true);
    try{await request("/rate",{number:0,finished:true,reviewPlan,eventId:eventId()});window.dispatchEvent(new Event("nipras:plan-change"));setMessage("");reload()}
    catch(e){setMessage(e.message)}
    finally{setBusy(false)}
  }
  if(error)return <button onClick={reload}>{error} · إعادة المحاولة</button>;
  if(!data)return <p>نستعيد أنشطتك…</p>;
  const fields={year:"السنة",cycle:"الدورة",type:"نوع السؤال"};
  const items=data.questions.map(q=>({...q,year:String(q.year||q.exam.match(/[0-9]{4}/)?.[0]||""),cycle:q.cycle??q.exam.replace(/[0-9]{4}/,"").trim(),type:q.options.length?"اختيار من متعدد":"مقالي"}));
  const all=items.map(q=>q.number);
  if(phase==="exam"&&group?.some(n=>!all.includes(n)))return <p role="alert">سؤال غير متاح. ارجع إلى خطتك واختر «إصلاح الأسئلة غير المتاحة».</p>;
  const pool=group?(extra?all.filter(n=>!group.includes(n)):group):all;
  const byId=new Map(items.map(q=>[q.number,q]));
  const numbers=pool.filter(n=>Object.entries(filters).every(([k,v])=>!v||byId.get(n)?.[k]===v));
  const current=numbers.includes(number)?number:numbers.find(n=>!data.history[n])??numbers[0];
  const answered=numbers.filter(n=>data.history[n]).length;
  const wrong=data.questions.find(q=>numbers.includes(q.number)&&q.number!==current&&data.history[q.number]?.last.correct===false)?.number;
  return <div className="rate-study">
    {message&&<p role="alert">{message}</p>}
    {phase==="summary"?<div className="rate-columns"><Summary done={reviewPlan?false:data.summary} finish={finish} busy={busy}/><LessonTutor lesson={lesson} activity="summary"/></div>:
      <>{group&&<button className="lp-btn" onClick={()=>{toggle(!extra);filter({});select(null)}}>{extra?"العودة إلى مجموعة الجلسة":"تدريب إضافي من البنك"}</button>}
      <h2>{lesson.label} · {data.questions.length} سؤالًا</h2>
      <div className="rate-filters">{Object.entries(fields).map(([k,label])=>{
        const values=[...new Set(items.filter(q=>pool.includes(q.number)).map(q=>q[k]).filter(Boolean))];
        return values.length>1&&<label key={k}>{label}<select value={filters[k]||""} onChange={e=>{filter({...filters,[k]:e.target.value});select(null)}}>
          <option value="">الكل</option>{values.map(v=><option key={v}>{v}</option>)}</select></label>;
      })}</div>
      <p>{group&&!extra?"مجموعة الجلسة":"بنك الأسئلة"} · أجبت عن {answered} من {numbers.length} · المتبقي {numbers.length-answered}</p>
      {!numbers.length?<p>لا توجد أسئلة مطابقة.</p>:<Question planId={extra?undefined:planId} lesson={lesson} numbers={numbers} key={String(extra)+current} question={data.questions.find(q=>q.number===current)} history={data.history} {...{request,reload,select,wrong}}/>}</>}
  </div>
}
