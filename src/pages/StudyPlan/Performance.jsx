import {localDate} from "../../../shared/learningMap";
import {Link} from "react-router-dom";
const levels=["يحتاج مراجعة مركزة","يحتاج تدريبًا إضافيًا","أداء جيد مع مراجعة الأخطاء","أداء قوي"];
export function Score({score,previous}){
  if(!score)return null;
  const name=n=>typeof n==="number"?"وزاري "+(n%1000):n.startsWith("book:")?"نشاط الكتاب "+n.slice(5):n.startsWith("quiz")?"اختبار "+n.slice(5):"تدريب "+n.slice(9);
  return <div className="learning-score">
    {score.total>0&&<p>{score.correct} صحيحة · {score.total-score.correct} خاطئة · الدقة من {score.first}٪ إلى {score.accuracy}٪</p>}
    <strong>{levels[score.level]||"نحتاج إجابات أكثر لتقييم مستواك"}</strong>
    {score.level==null&&<p>جرّب تدريب الدرس أو أسئلة اختيار من متعدد.</p>}
    {!!score.wrong.length&&<p>للمراجعة · {score.wrong.map(name).join("، ")}</p>}
    {!!score.repeated.length&&<p>تكرّر الخطأ · {score.repeated.map(name).join("، ")}</p>}
    {previous?.total>0&&score.total>0&&<p>دقة الخطة الأصلية {previous.accuracy}٪ · المتابعة {score.accuracy}٪</p>}
  </div>
}
export function Evaluation({plan,data,rows,onFollow}){
  const parent=data.plans.find(p=>p._id===plan.origin);
  const ids=[...new Set(plan.sessions.map(s=>s.lessonId))];
  const suggestion=plan.suggestion;
  const past=rows.filter(x=>!x.rest&&x.s.date<localDate());
  const pending=rows.filter(x=>!x.rest&&!x.done);
  if(!plan.finished||pending.length)return plan.form.type!=="weekly"?null:<p>إجمالي الأسبوع · {ids.length} دروس · بقي {pending.length} نشاطًا · {pending.reduce((n,x)=>n+x.a.minutes,0)} د</p>;
  const label=suggestion?.enrich.length===suggestion?.lessonIds.length?"عزّز إتقانك بأسئلة وزارية":"أنشئ خطة لتحسين مستواي";
  return <details open={new URLSearchParams(location.search).get("report")==="1"||!pending.length}>
    <summary>تقييم الخطة · {ids.length} دروس · بقي {pending.length} نشاطًا · {pending.reduce((n,x)=>n+x.a.minutes,0)} د</summary>
    {!!past.length&&<p>من الأنشطة المستحقة قبل اليوم أنجزت {past.filter(x=>x.done).length} من {past.length} · المتأخر {past.filter(x=>!x.done).length}</p>}
    {ids.map(id=><div key={id}><h4>{data.marks.find(m=>m.id===id)?.label}</h4><Score score={plan.performance?.[id]} previous={parent?.performance?.[id]}/></div>)}
    <Link className="map-link" to="/quizzes?tab=errors">مراجعة أخطائي</Link>
    {!!suggestion?.lessonIds.length&&(onFollow?<button className="map-primary" onClick={()=>onFollow(plan)}>{label}</button>:<Link className="map-primary" to={"/study-plan?follow="+plan._id}>{label}</Link>)}
  </details>
}
