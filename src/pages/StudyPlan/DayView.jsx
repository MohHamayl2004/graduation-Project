import {usePrefs,format} from "../../settings/provider";
import {Link} from "react-router-dom";
import {ArrowLeft,BookOpen,CalendarDays,Check,Clock3,Coffee,FileText,GraduationCap,ListChecks,Lock,PenLine,Presentation,Timer} from "lucide-react";
import SubjectArt,{palette} from "./SubjectArt";
import {overview} from "../../../shared/planSteps";
import {localDate} from "../../../shared/learningMap";
import "./day-view.css";

export function minutesLeft(x,data){
    const plan=data.plans.find(p=>p._id===new URLSearchParams(x.query).get("plan"));
    if(x.a.numbers?.length)return 4*x.a.numbers.filter(n=>!plan?.attempted?.includes(n)).length;
    if(x.a.code&&x.a.to>x.a.from){
      const cursor=data.marks.find(m=>m.id===x.s.lessonId)?.board?.parts.find(b=>b.code===x.a.code)?.cursor||0;
      return Math.ceil(x.a.minutes*Math.max(0,x.a.to-Math.max(x.a.from,cursor))/(x.a.to-x.a.from));
    }
    return x.a.minutes;
}

export function ActivityIcon({row}){
  const Icon=row.done?Check:row.lock?Lock:({board:Presentation,example:BookOpen,practice:PenLine,exam:ListChecks,quiz:GraduationCap,summary:FileText}[row.a.id]||BookOpen);
  return <Icon aria-hidden="true" size={18}/>;
}
export function DayHeader({rows,data,date,compact}){
  const work=rows.filter(x=>!x.rest), pending=work.filter(x=>!x.done);
  const current=pending.find(x=>!x.lock)||pending[0];
  const {percent}=overview(work);
  const planned=work.reduce((n,r)=>n+r.a.minutes,0);
  const left=pending.reduce((n,r)=>n+minutesLeft(r,data),0);
  const {p,t}=usePrefs();
  const title=format(p,date+"T12:00:00Z",{weekday:"long",day:"numeric",month:"long"});
  return <header className={"day-hero"+(compact?" is-short":"")}>
    <div className="day-top">
      <div><span><CalendarDays size={17}/>{title}</span><h2>{date===localDate()?t("خطة اليوم|Today’s plan"):t("خطة الدراسة|Study plan")}</h2></div>
      {!!work.length&&<div className="day-ring" style={{"--amount":percent+"%"}}><b>{percent}٪</b></div>}
    </div>
    {!!work.length&&<>
      <div className="day-numbers"><span><Check size={17}/>{work.length-pending.length} من {work.length} أنشطة</span>
        <span><BookOpen size={17}/>{new Set(work.map(r=>r.s.lessonId)).size===1?"درس واحد":new Set(work.map(r=>r.s.lessonId)).size+" دروس"}</span>
        <span><Clock3 size={17}/>{planned} د دراسة</span><span><Timer size={17}/>باقي {left} د</span></div>
      {current?<div className="day-action"><div><small>{current.s.subjectTitle} · {current.s.lessonTitle}</small><strong>{current.a.title} · {minutesLeft(current,data)} د</strong></div>
        {current.lock||<Link className="study-go" to={current.url}>{left<planned||data.states[current.s.lessonId]==="in_progress"?"تابع من حيث توقفت":"ابدأ الدراسة"}<ArrowLeft size={18}/></Link>}</div>:<strong>أتممت أنشطة اليوم ✓</strong>}
    </>}
  </header>
}
export function Session({s,number,group,current,next,plan,data,children}){
  const {p}=usePrefs();
  const clock=value=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?value:new Intl.DateTimeFormat(p.locale==="ar"?"ar-PS":"en-GB",{hour:"2-digit",minute:"2-digit",hour12:p.clock===12,timeZone:"UTC",numberingSystem:p.numbers}).format(new Date("2024-01-01T"+value+":00Z"));
  const done=group.filter(x=>x.done).length;
  const finished=done===group.length;
  const start=group.find(x=>!x.done&&!x.lock)||group.find(x=>!x.done)||group[0];
  const id=data.marks.find(m=>m.id===s.lessonId)?.subjectId||s.lessonId.split("-")[0];
  const active=current?current.s===s:next?.s===s;
  if(!start)return null;
  const source=plan.origin&&data.plans.find(p=>p._id===plan.origin);
  const kind=source?.suggestion?.enrich?.includes(s.lessonId)?"تعزيز":plan.origin?"متابعة":s.review?"مراجعة":"دراسة جديدة";
  return <div className="day-point" data-active={active} data-finished={finished}>
    <span className="day-index">{finished?<Check size={18}/>:number}</span>
    <article id={current?.s===s?current.query:undefined}>
      <div className="day-session">
        <div className="day-art" style={{background:palette(id).bg}}><SubjectArt id={id}/></div>
        <div><small>{s.subjectTitle} · {kind}</small>
          <h4>{s.lessonTitle}</h4><span className="day-time">{s.start&&s.end&&<bdi dir="ltr">{clock(s.start)} – {clock(s.end)}</bdi>}<span>{s.minutes} دقيقة</span></span></div>
        {start.lock?<small>{start.lock}</small>:<Link className="day-start" to={start.url}>{finished?"راجع":done||data.states[s.lessonId]==="in_progress"?"تابع":"ابدأ"}<ArrowLeft size={16}/></Link>}
      </div>
      <div className="day-progress"><progress value={done} max={group.length}/><small>{done} من {group.length} أنشطة</small></div>
      <details open={active}><summary>تفاصيل الجلسة</summary><ol className="day-items">
        {group.map(row=><li key={row.query} data-done={row.done}>
          <ActivityIcon row={row}/><div>{row.lock?<strong>{row.a.title}</strong>:<Link to={row.url}>{row.a.title}</Link>}
          <small>{row.done?"مكتمل":row.lock|| (row===next?"التالي":s.date<localDate()?"متأخر":"لم يبدأ")}</small>
          {row.a.guidance&&<details><summary>نصيحة للدراسة</summary><p>{row.a.guidance}</p></details>}</div>
          <span>{row.a.minutes} د</span>
        </li>)}
      </ol></details>
      {children}
    </article>
    {plan.breaks.filter(b=>b.date===s.date&&b.start===s.end).map(b=><div className="day-break" key={b.start}><Coffee size={17}/>استراحة · {b.minutes} دقائق</div>)}
  </div>
}
