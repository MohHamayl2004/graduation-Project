import {useEffect,useRef,useState} from "react";
import {useTutorChat} from "../../hooks/useTutorChat";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {eventId} from "../../services/eventId";
import MathText from "../AITutor/components/MathText";
import "./rate.css";

const math = text => <MathText text={text}/>;
const source = page => import.meta.env.BASE_URL+"study/rate/page-"+String(page).padStart(2,"0")+".jpg";

export function LessonTutor({activity,number,event}){
  const title={exam:"سؤال وزاري "+number,video:"فيديو الشرح",summary:"تلخيص الدرس"}[activity];
  const {state,send,stop}=useTutorChat({autoOpen:false,title:"متوسط التغير · "+title});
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
    try{await send(content,{studyContext:{lessonId:"math-u1-l1",activity,number,eventId:event}})}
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

function Question({question:q,history,request,reload,select,wrong}){
  const [answer,setAnswer]=useState(""),[result,setResult]=useState(null);
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  const id=useRef(eventId());
  async function submit(){
    if(busy||!answer.trim()||result)return;
    setBusy(true);setError("");
    try{
      const response=await request("/rate",{number:q.number,answer,eventId:id.current});
      setResult(response.result);reload();
    }catch(e){setError(e.message)}
    finally{setBusy(false)}
  }
  return <div className="rate-columns">
    <section>
      <h2>أسئلة وزارية</h2>
      <label>السؤال <select disabled={busy} value={q.number} onChange={e=>select(Number(e.target.value))}>
        {Array.from({length:33},(_,i)=><option key={i} value={i+1}>{i+1} من 33 {history[i+1]?" · تمت المحاولة":""}</option>)}
      </select></label>
      <p>{q.exam} · <a href={source(q.page)} target="_blank" rel="noreferrer">صورة السؤال · ص {q.page}</a></p>
      <h3>{math(q.prompt)}</h3>
      <fieldset disabled={busy||!!result}>
        {q.options.length?q.options.map((o,i)=><label key={i}>
          <input type="radio" name="rate-option" checked={answer==="أبجد"[i]} onChange={()=>setAnswer("أبجد"[i])}/>
          {"أبجد"[i]} · {math("$"+o+"$")}
        </label>):<textarea rows={5} aria-label="إجابتك وخطوات الحل" value={answer} maxLength={2000} placeholder="اكتب خطواتك والنتيجة…" onChange={e=>setAnswer(e.target.value)}/>}
      </fieldset>
      {!result&&<button className="lp-btn" disabled={!answer.trim()||busy} onClick={submit}>{busy?"جارٍ الحفظ…":"اعتماد الإجابة"}</button>}
      {error&&<p role="alert">{error}</p>}
      {result&&<div className="rate-result" role="status">
        <h3>{result.correct===null?"غير مصحّح آليًا · قارن خطواتك بالحل":result.correct?"إجابة صحيحة":"إجابة غير صحيحة"}</h3>
        <p>المفتاح · ص ٩ · <bdi>{result.sourceKey}</bdi></p>
        <h3>حل نموذجي من إعداد نبراس</h3>
        {result.preparedSolution.split(". ").map((line,i)=><p key={i}>{i+1}. {math(line)}</p>)}
        <button className="lp-btn" onClick={()=>{id.current=eventId();setResult(null);setAnswer("")}}>محاولة جديدة</button>
      </div>}
      <div className="rate-nav">
        <button disabled={busy||q.number===1} onClick={()=>select(q.number-1)}>السابق</button>
        {wrong&&<button disabled={busy} onClick={()=>select(wrong)}>مراجعة خطأ سابق</button>}
        <button disabled={busy||q.number===33} onClick={()=>select(q.number+1)}>التالي</button>
      </div>
    </section>
    <LessonTutor key={id.current} activity="exam" number={q.number} event={result?id.current:undefined}/>
  </div>
}

export default function RateStudy({phase}){
  const {data,request,reload,error}=useSelectedStudy("/rate");
  const [number,select]=useState(1),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  async function finish(){
    if(busy)return;
    setBusy(true);
    try{await request("/rate",{number:0,finished:true,eventId:eventId()});setMessage("");reload()}
    catch(e){setMessage(e.message)}
    finally{setBusy(false)}
  }
  if(error)return <button onClick={reload}>{error} · إعادة المحاولة</button>;
  if(!data)return <p>نستعيد أنشطتك…</p>;
  const wrong=data.questions.find(q=>q.number!==number&&data.history[q.number]?.last.correct===false)?.number;
  return <div className="rate-study">
    {message&&<p role="alert">{message}</p>}
    {phase==="summary"?<div className="rate-columns"><Summary done={data.summary} finish={finish} busy={busy}/><LessonTutor activity="summary"/></div>:
      <><p>أجبت عن {data.answered} من 33 · {data.attempts} محاولة</p>
      <Question key={number} question={data.questions[number-1]} history={data.history} {...{request,reload,select,wrong}}/></>}
  </div>
}
