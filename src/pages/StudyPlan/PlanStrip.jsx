import {useEffect,useState} from "react";
import {Link,useLocation} from "react-router-dom";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {localDate} from "../../../shared/learningMap";
import {overview,steps,resolveStep} from "../../../shared/planSteps";
import "./strip.css";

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
export function PlanCard({user,legacy}){
  const {data,error,reload}=useSelectedStudy();
  const [,update]=useState(0);
  const key=preference(user);
  const p=data&&chosen(key,data.plans);
  useEffect(()=>{if(p)follow(key,p._id)},[key,p]);
  const today=localDate();
  const rows=p?steps(p,data):[];
  const {first,late,upcoming,percent}=overview(rows,today);
  const target=first||rows[0];
  if(data&&!target&&legacy)return legacy;
  return <section className="study-strip" dir="rtl">
    <h2>خطتك الدراسية</h2>
    {error?<Retry reload={reload}/>:!data?"جارٍ التحميل…":!target?<Link to="/study-plan">أنشئ خطة دراسية ←</Link>:<>
    {data.plans.length>1&&<select aria-label="الخطة المتابعة" value={p._id} onChange={e=>{follow(key,e.target.value);update(v=>v+1)}}>
      {data.plans.map((x,i)=><option key={x._id} value={x._id}>{x.form.type==="weekly"?"أسبوعية":"يومية"} · {x.form.periodStart} · {i+1}</option>)}
    </select>}
    <span>{percent}٪ مكتمل · {p.minutes} دقيقة</span>
    {late&&<p>جلسة سابقة غير مكتملة · {late.s.lessonTitle} {late.s.date}</p>}
    {upcoming&&upcoming.s.date>today&&<p>{p.form.periodStart<=today&&!rows.some(r=>r.s.date===today)?"اليوم راحة · ":""}الجلسة القادمة {upcoming.s.date} · {upcoming.s.lessonTitle}</p>}
    {first?<><strong>{first.s.date} · {first.s.lessonTitle} · {first.a.title} ({first.a.minutes} د)</strong>
      {first.lock||<Link className="study-go" to={first.url}>{percent||late||data.states[first.s.lessonId]==="in_progress"?"تابع من حيث توقفت":"ابدأ الدراسة"} ←</Link>}</>:<>أتممت خطتك ✓ <Link to="/study-plan">أنشئ خطة جديدة</Link></>}
    <Link to={back(target)}>عرض الخطة كاملة</Link>
    </>}
  </section>
}

export function PlanStrip(props){
  const {search}=useLocation();
  const q=new URLSearchParams(search);
  return q.has("plan")?<Strip {...props} q={q} search={search}/>:null;
}
function Strip({q,search,lessonId,book,setExam,activePhase,setReviewPlan,onPhase}){
  const {data,error,reload}=useSelectedStudy();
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
  const next=rest.find(x=>!x.rest);
  const day=rows.filter(x=>x.s.date===r.s.date);
  const today=next?.s.date===r.s.date;
  return <nav className="study-strip" dir="rtl" aria-label="خطتي الدراسية" key={search}>
    <details><summary>خطتي الدراسية · {r.s.lessonTitle} · {book?"الكتاب التفاعلي":activePhase==="exam"?"الأسئلة الوزارية":current.a.title} · {overview(rows).percent}٪</summary>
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
    {next&&(next.lock?<span>🔒 {next.a.title} · {next.lock}</span>:<Link className="study-go" to={next.url}>{today?"التالي":"يوم "+next.s.date} · {next.i!==r.i&&next.s.lessonTitle+" · "}{next.a.title} ←</Link>)}
  </nav>
}
