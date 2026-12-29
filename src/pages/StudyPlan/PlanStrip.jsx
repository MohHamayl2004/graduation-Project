import {useEffect,useState} from "react";
import {Link,useLocation} from "react-router-dom";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {localDate} from "../../../shared/learningMap";
import {overview,steps,resolveStep} from "../../../shared/planSteps";
import "./strip.css";
import {DayHeader,minutesLeft,ActivityIcon} from "./DayView";

export const preference=user=>"nipras.follow."+ (user._id||user.id)+"."+user.stream;
export function follow(key,id){
  try{localStorage.setItem(key,id)}catch{}
}
export function chosen(key,plans){
  let id;
  try{id=localStorage.getItem(key)}catch{}
  return plans.find(p=>p._id===id)||plans.at(-1);
}
const back=row=>"/study-plan?"+row.query;
function Retry({reload}){return <button onClick={reload}>تعذّر تحميل خطتك · حاول مجددًا</button>}
function Move({row,reload,request}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function submit(e){
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    if(busy||!confirm("نقل الجلسة كاملة مع حفظ الإنجاز السابق؟"))return;
    setBusy(true);
    try{
      await request("/plans/"+new URLSearchParams(row.query).get("plan")+"/move",{session:row.i,date:form.get("date"),start:form.get("start")});
      reload();
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  return <details><summary>إعادة الجدولة</summary><form onSubmit={submit}>
    <p>حدّد فترة فراغ للجلسة كاملة · {row.s.minutes} د</p>
    <input type="date" name="date" min={localDate()} required aria-label="تاريخ الجلسة"/>
    <input type="time" name="start" required aria-label="بداية الجلسة"/>
    <button disabled={busy}>تأكيد النقل</button><p role="alert">{error}</p>
  </form></details>
}
export function PlanCard({user,legacy}){
  const {data,error,reload,request}=useSelectedStudy();
  if(error)return <Retry reload={reload}/>;
  if(!data)return <p>نحمّل خطة اليوم…</p>;
  if(!data.plans.length&&legacy)return legacy;
  const today=localDate();
  const all=data.plans.flatMap(p=>steps(p,data).filter(x=>!data.plans.some(child=>child.form.parentWeeklyId===p._id&&child.sessions.some(s=>s.date===x.s.date&&s.lessonId===x.s.lessonId)))).filter(x=>!x.rest).sort((a,b)=>a.s.date.localeCompare(b.s.date)||(a.s.start||"").localeCompare(b.s.start||""));
  const rows=all.filter(x=>x.s.date===today),pending=rows.filter(x=>!x.done);
  const first=pending.find(x=>!x.lock)||pending[0];
  const late=[...new Map(all.filter(x=>!x.done&&x.s.date<today).map(x=>[JSON.stringify([x.s.lessonId,x.a.id,x.a.code,x.a.from,x.a.offsetMinutes,x.a.numbers]),x])).values()];
  const remaining=x=>minutesLeft(x,data);
  function startTime(row){
    if(!row.s.start)return "دون وقت محدّد";
    const [h,m]=row.s.start.split(":").map(Number);
    const offset=all.filter(x=>x.s===row.s).slice(0,all.filter(x=>x.s===row.s).indexOf(row)).reduce((sum,x)=>sum+x.a.minutes,0);
    const time=h*60+m+offset;
    return [Math.floor(time/60),time%60].map(n=>String(n).padStart(2,"0")).join(":");
  }

  const item=x=><article key={x.query} className="bank-tile">
    <small><ActivityIcon row={x}/> {x.s.date} · {startTime(x)} · {x.s.subjectTitle}</small>
    <strong>{x.s.lessonTitle} · {x.a.title}</strong><span>{x.done?x.a.minutes:remaining(x)} دقيقة · {x.done?"مكتمل":x.lock||"متبقٍ"}</span>
    {!x.done&&!x.lock&&<Link to={x.url}>متابعة ←</Link>}
    {x.s.date<today&&<Move row={x} reload={reload} request={request}/>}
  </article>;
  return <section className="today-plan" dir="rtl">
    <DayHeader date={today} rows={rows} data={data} compact/>
    {rows.length?<>
      <div className="day-next">{pending.filter(x=>x!==first).slice(0,2).map(item)}</div>
      <details><summary>عرض جميع أنشطة اليوم</summary><div className="bank-list">{rows.map(item)}</div></details>
    </>:<p>{!all.length?"أنشئ خطتك الأولى":all.every(r=>r.done)?"أنهيت خططك ✓":all.some(r=>r.s.date>today)?"يوم راحة · لا أنشطة اليوم":"لا توجد أنشطة اليوم"}</p>}
    {!!late.length&&<details className="day-late"><summary>متبقي من الأيام السابقة · {late.length}</summary><div className="bank-list">{late.map(item)}</div></details>}
    <Link className="day-all" to={first?back(first):"/study-plan"}>عرض الخطة كاملة ←</Link>
  </section>
}

export function PlanStrip(props){
  const {search}=useLocation();
  const q=new URLSearchParams(search);
  return q.has("plan")?<Strip {...props} q={q} search={search}/>:null;
}
function Strip({q,search,lessonId,book,setExam,activePhase,setReviewPlan,onPhase}){
  const {data,error,reload,request}=useSelectedStudy();
  const p=data?.plans.find(x=>x._id===q.get("plan"));
  const rows=p?steps(p,data):[];
  const r=resolveStep(rows,q);
  const valid=r&&r.s.lessonId===lessonId&&(!book||data.marks.find(m=>m.id===lessonId)?.path===window.location.pathname);
  const phase=valid&&!r.lock&&r.phase!=="book"?r.phase:"intro";
  useEffect(()=>{
    if(data&&valid&&!book){setExam(r.a.numbers?{numbers:r.a.numbers,planId:p._id}:null);setReviewPlan(r.s.review&&!p.summaryReviewed?p._id:null);onPhase(phase)}
  },[search,phase,!!valid,p?.summaryReviewed]);
  useEffect(()=>{
    window.addEventListener("nipras:plan-change",reload);
    return ()=>window.removeEventListener("nipras:plan-change",reload);
  },[reload]);
  if(error)return <Retry reload={reload}/>;
  if(!data)return null;
  if(!valid)return <div className="study-strip">تغيّرت الخطة أو لم تعد متاحة. <Link to="/study-plan">عرض الخطط</Link></div>;
  const current=!book&&activePhase!==phase?rows.find(x=>x.i===r.i&&x.phase===activePhase)||r:r;
  const rest=rows.slice(rows.indexOf(current)+1);
  const next=rest.find(x=>!x.rest&&!(x.a.legacy&&!x.a.code));
  const day=rows.filter(x=>x.s.date===r.s.date);
  const today=next?.s.date===r.s.date;
  return <nav className="study-strip" dir="rtl" aria-label="خطتي الدراسية" key={search}>
    <details><summary>خطتي الدراسية · {rows.filter(x=>!x.rest).indexOf(current)+1} من {rows.filter(x=>!x.rest).length}<br/>{r.s.lessonTitle} · {book?"الكتاب التفاعلي":activePhase==="exam"?"الأسئلة الوزارية":current.a.title} · {overview(rows).percent}٪ <progress value={overview(rows).percent} max="100"/></summary>
      {Array.from(new Set(rows.map(x=>x.s.date))).map(date=><details key={date} open={date===r.s.date}>
        <summary>{date}</summary>
        {p.sessions.map((s,i)=>s.date===date&&<details key={i} open={i===r.i}>
          <summary>{s.lessonTitle} · {s.start||s.minutes+" دقيقة"}</summary>
          {rows.filter(x=>x.i===i).map((x,j)=>x.rest?<p key={j}>استراحة · {x.rest} دقائق</p>:x.lock?<p key={j}>{x.a.title} · 🔒 {x.lock}</p>:<Link key={j} aria-current={x===current?"step":undefined} to={x.url}>{x.done?"✓ ":""}{x.a.title} {x===current?"· الحالي":x===next?"· التالي":""}</Link>)}
        </details>)}
      </details>)}
    </details>
    <Link to={back(current)}>→ العودة إلى خطتي</Link>
    {r.lock&&<span>{r.lock}</span>}
    {rest[0]?.rest&&<span>استراحة {rest[0].rest} د</span>}
    {!today&&<span>{day.every(x=>x.rest||x.done)?"أنجزت اليوم ✓":"نهاية اليوم · بقيت أنشطة"}</span>}
    {!next&&p.finished&&<Link className="study-go" to={back(current)+"&report=1"}>عرض تقييم الخطة</Link>}
    {next&&(next.lock?<span>🔒 {next.a.title} · {next.lock}</span>:<Link className="study-go" to={next.url}>{today?"التالي":"يوم "+next.s.date} · {next.i!==r.i&&next.s.lessonTitle+" · "}{next.a.title} ←</Link>)}
  </nav>
}
