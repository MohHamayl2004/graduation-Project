import {useEffect,useRef,useState} from "react";
import {steps,resolveStep,overview} from "../../../shared/planSteps";
import {preference,follow,chosen} from "./PlanStrip";
import {useLocation,Link} from "react-router-dom";
import {X} from "lucide-react";
import {examGroup,focusCatalog,buildFocus,complete,selectionEstimate} from "../../../shared/focusedPlan";
import {localDate} from "../../../shared/learningMap";
import {addDays,studySlotError,validDate} from "../../../shared/studyPlanRules";
import {eventId} from "../../services/eventId";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import TimeWheelPicker from "./TimeWheelPicker";
import SubjectArt from "./SubjectArt";
import {colors} from "./course";
import "./selected.css";

const dayName = date=>new Date(date+"T12:00:00Z").toLocaleDateString("ar-PS",{weekday:"long",day:"numeric",month:"long"});
const empty = ()=>({type:"daily",goal:"regular",periodStart:localDate(),lessonIds:[],studyDays:[],budgets:{},slots:[{start:"",end:""}],examDate:""});
const status = s=>complete(s) ? "✓ مكتمل" : s==="revision" ? "مراجعة" : s==="in_progress" ? "قيد التقدّم" : "جديد";

function IndexDialog({subject,selected,states,set,close,legacy}){
  const ref=useRef(null);
  useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close()},[]);
  const count=subject.lessons.filter(l=>selected.includes(l.id)).length;
  function toggle(ids,checked){
    set(checked?[...new Set([...selected,...ids])]:selected.filter(id=>!ids.includes(id)));
  }
  return <dialog className="course-dialog selected-index" ref={ref} dir="rtl" style={colors(subject.id)} aria-label={subject.title} onCancel={close}>
    <div className="course-shell">
      <header><span><SubjectArt id={subject.id}/></span><div><h2>{subject.title}</h2><p>{count} من {subject.lessons.length} درسًا محدّدًا</p></div>
      <button aria-label="إغلاق" onClick={close}><X/></button></header>
      <div className="course-body">
        <h3>أي دروس بدك تضيف لخطتك؟</h3>
        {subject.units.map(unit=>{
          const ids=unit.lessons.map(l=>l.id), n=ids.filter(id=>selected.includes(id)).length;
          return <details key={unit.id}><summary>{unit.name} · {n} / {ids.length}</summary>
            <label><input type="checkbox" checked={n===ids.length} ref={el=>{if(el)el.indeterminate=n>0&&n<ids.length}} onChange={e=>toggle(ids,e.target.checked)}/>تحديد الوحدة كاملة</label>
            {unit.lessons.map(l=><label key={l.id}><input type="checkbox" checked={selected.includes(l.id)} onChange={e=>toggle([l.id],e.target.checked)}/>{l.label}<small>{status(states[l.id])}</small></label>)}
          </details>
        })}
        <button className="map-link" onClick={()=>toggle(subject.lessons.map(l=>l.id),false)}>إلغاء اختيار المادة</button>
      </div>
      <footer><button className="map-primary" onClick={close}>حفظ الاختيارات</button>
        <button className="map-link" onClick={legacy}>خطة المادة من نقطة بداية</button></footer>
    </div>
  </dialog>
}

function Availability({form,change}){
  const weekly=form.type==="weekly",linked=!!form.parentWeeklyId;
  const dates=validDate(form.periodStart)?Array.from({length:7},(_,i)=>addDays(form.periodStart,i)):[];
  const slots=form.slots.map(slot=>({...slot,date:form.periodStart}));
  const checked=form.studyDays;
  function adjust(i,key,value){
    return slots.map((s,j)=>i===j?{...s,[key]:value}:s);
  }
  return <>
    <h2>أيام الدراسة والراحة</h2>
    <div className="pick-fields">
      <label>نوع الخطة<select disabled={linked} value={form.type} onChange={e=>change({type:e.target.value})}><option value="daily">يومية</option><option value="weekly">أسبوعية</option></select></label>
      <label>هدف الدراسة<select disabled={linked} value={form.goal} onChange={e=>change({goal:e.target.value})}><option value="regular">دراسة اعتيادية</option><option value="exam">تحضير لامتحان</option></select></label>
      <label>{weekly?"بداية الأسبوع":"تاريخ الدراسة"}<input disabled={linked} type="date" value={form.periodStart} onChange={e=>change({periodStart:e.target.value,studyDays:[],budgets:{}})}/></label>
      {form.goal==="exam"&&<label>موعد الامتحان<input disabled={linked} type="date" min={form.periodStart} value={form.examDate} onChange={e=>change({examDate:e.target.value})}/></label>}
    </div>
    {weekly?<><p>اختر أيام الدراسة وحدّد ميزانية كل يوم بالدقائق إذا رغبت. بتحدد الساعات عند تجهيز اليومية.</p>
      {dates.map(date=>{
        const active=checked.includes(date);
        return <div key={date} className="pick-day"><label><input type="checkbox" checked={active} disabled={!active&&form.goal==="exam"&&!!form.examDate&&date>form.examDate}
          onChange={()=>change({studyDays:active?checked.filter(d=>d!==date):[...checked,date]})}/>{dayName(date)}</label>
          {active?<input type="number" aria-label={"دقائق "+dayName(date)} min="1" max="1440" placeholder="بدون حد محدّد" value={form.budgets[date]??""} onChange={e=>change({budgets:{...form.budgets,[date]:e.target.value===""?null:Number(e.target.value)}})}/>:<small>راحة</small>}</div>
      })}
      <p>أيام الدراسة · {checked.map(dayName).join("، ")||"لم تُحدّد"}</p>
      <p>أيام الراحة · {dates.filter(d=>!checked.includes(d)).map(dayName).join("، ")||"لا يوجد"}</p></>:
    <><p>فترات الدراسة بتوقيت فلسطين · الفواصل بين الفترات للراحة</p>
      {slots.map((slot,i)=><div key={i}>
        <div className="pick-day">
          <TimeWheelPicker label="من" value={slot.start} validate={time=>studySlotError(adjust(i,"start",time),i,{requireComplete:false})} onChange={time=>change({slots:adjust(i,"start",time)})}/>
          <TimeWheelPicker label="إلى" disabled={!slot.start} value={slot.end} suggestedValue={slot.start} validate={time=>studySlotError(adjust(i,"end",time),i)} onChange={time=>change({slots:adjust(i,"end",time)})}/>
          {slots.length>1&&<button className="map-link" onClick={()=>change({slots:slots.filter((_,j)=>i!==j)})}>حذف الفترة</button>}
        </div>
        {slot.end&&<p role="alert">{studySlotError(slots,i)}</p>}
      </div>)}
      <button className="map-link" disabled={slots.length>=28} onClick={()=>change({slots:[...slots,{start:"",end:""}]})}>＋ أضف فترة</button></>}
  </>;
}

function ExamUpgrade({plan,data,request,reload}){
  const [count,setCount]=useState(3),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [preview,show]=useState(null);
  const lesson=plan.sessions.find(s=>data.bank?.[s.lessonId]&&(!plan.sessions.some(t=>t.lessonId===s.lessonId&&t.activities.some(a=>a.numbers))||s.activities.some(a=>a.numbers?.some(n=>!data.bank[s.lessonId].includes(n)))));
  if(!lesson)return null;
  if(!data.bank[lesson.lessonId].length)return <p>لا توجد أسئلة بديلة منشورة حاليًا.</p>;
  const existing=plan.sessions.filter(s=>s.lessonId===lesson.lessonId).flatMap(s=>s.activities.flatMap(a=>a.numbers||[]));
  if(existing.length&&existing.every(n=>data.bank[lesson.lessonId].includes(n)))return null;
  async function submit(confirm){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const result=await request("/plans/"+plan._id+"/exams",{count,confirm,lessonId:lesson.lessonId});
      if(confirm){show(null);reload()}else show(result);
    }catch(e){setError(e.message);show(null)}finally{setBusy(false)}
  }
  return <details><summary>{existing.length?"إصلاح الأسئلة غير المتاحة":"إضافة أسئلة وزارية لخطتي"}</summary>
    {!existing.length&&<ExamCount value={count} set={v=>{setCount(v);show(null)}}/>}
    <button disabled={busy} className="map-link" onClick={()=>submit(null)}>معاينة المجموعة</button>
    {error&&<p role="alert">{error}</p>}
    {preview&&<><b>{preview.lesson} · {preview.when} · {preview.extra} دقيقة إضافية</b>
      {preview.prompts.map((text,i)=><p key={i}>{preview.missing[i]?"بدل "+preview.missing[i]+" · ":""}س{preview.numbers[i]} · {text}</p>)}
      <button disabled={busy} className="map-primary" onClick={()=>submit(preview)}>تأكيد التعديل</button></>}
  </details>;
}
function ExamCount({value,set}){
 return <label>عدد الأسئلة الوزارية <select value={value} onChange={e=>set(Number(e.target.value))}>
 {Array.from({length:8},(_,i)=><option key={i} value={i+1}>{i+1} · {(i+1)*4} دقيقة</option>)}
 </select></label>;
}

export function SelectedPlans({data,linkDay,refresh,store,remove,request,reload}){
  const {search}=useLocation();
  const [active,setActive]=useState("");
  const target=resolveStep(data.plans.flatMap(p=>steps(p,data)),new URLSearchParams(search));
  useEffect(()=>{
    if(target)document.getElementById(target.query)?.scrollIntoView({block:"center"});
  },[search,data]);
  return data.plans.map((plan,i)=>{
    const weekly=plan.form.type==="weekly";
    const dates=[...new Set(plan.sessions.map(s=>s.date))];
    const rows=steps(plan,data);
    const selected=((data.plans.some(x=>x._id===active)&&active)||chosen(store,data.plans)?._id)===plan._id;
    const current=target&&rows.find(r=>r.query===target.query);
    return <details className="pick-saved" key={plan._id} open={target?!!current:i===0}>
      <summary>خطة {weekly?"أسبوعية":plan.form.parentWeeklyId?"يومية مرتبطة":"يومية"} · {plan.form.periodStart} · {overview(rows).percent}٪ مكتمل</summary>
      {store&&<><button className="map-link" disabled={selected} onClick={()=>{follow(store,plan._id);setActive(plan._id)}}>{selected?"✓ خطتي المتابعة":"متابعة هذه الخطة"}</button>
      <button className="map-link" onClick={()=>remove(plan)}>حذف الخطة</button></>}
      {request&&<ExamUpgrade {...{plan,data,request,reload}}/>}
      {plan.form.examDate&&<p>الامتحان · {plan.form.examDate}</p>}
      {refresh && data.personalizedAt && plan.personalizedAt!==data.personalizedAt && <button className="map-link" onClick={()=>refresh(plan)}>تحديث توزيع الأنشطة حسب تفضيلاتي</button>}
      {dates.map(date=><section key={date}>
        <h3>{dayName(date)}</h3>
        {plan.sessions.filter(s=>s.date===date).map((s,j)=>{
          const state=data.states[s.lessonId],review=s.review||complete(state);
          const group=rows.filter(r=>r.s===s&&!r.rest);
          const start=group.find(r=>!r.done&&!r.lock)||group.find(r=>!r.done)||group[0];
          return <article key={j} id={current?.s===s?current.query:undefined}>
            <small>{s.subjectTitle} · {s.unitTitle} · {s.review?"مراجعة":"دراسة"} · {s.review?(group.every(r=>r.done)?"مراجعة مكتملة":"مراجعة مطلوبة"):status(state)}</small>
            <h4>{s.lessonTitle} · {s.minutes} دقيقة {s.start&&<bdi>{s.start} – {s.end}</bdi>}</h4>
            <details open={current?.s===s}><summary>الأنشطة المطلوبة</summary>{group.map(({a,done,lock,url})=><p key={a.id}>{lock?<span>🔒 {a.title} · {lock}</span>:<Link className="map-link" to={url}>{done?"✓ ":""}{a.title} · {a.minutes} د</Link>} {a.guidance}</p>)}</details>
            {start.lock?start.lock:<Link className="map-primary" to={start.url}>{review||state==="revision"?"راجع":state==="in_progress"?"تابع":"ابدأ"}</Link>}
            {plan.breaks.filter(b=>b.date===date&&b.start===s.end).map(b=><p key={b.start}>استراحة · {b.minutes} دقائق</p>)}
          </article>
        })}
        {weekly&&linkDay&&<button className="map-link" onClick={()=>linkDay(plan,date)}>تجهيز يومية لهذا اليوم</button>}
      </section>)}
    </details>
  });
}

export default function SelectedStudy({user,children,legacy,assessment,subjects}){
  const {request,reload,error,data}=useSelectedStudy();
  const store="nipras.pick."+ (user._id||user.id)+"."+user.stream;
  const adviceKey=store+".advice";
  const [expanded,expand]=useState(()=>{try{return JSON.parse(localStorage.getItem(adviceKey))??matchMedia("(min-width:961px)").matches}catch{return false}});
  const catalog=focusCatalog(user.stream);
  const [form,setForm]=useState(()=>{
    try{
      const draft=JSON.parse(localStorage.getItem(store));
      if(Array.isArray(draft?.lessonIds)&&Array.isArray(draft.slots)&&Array.isArray(draft.studyDays)&&draft.budgets)return draft;
    }catch{ /* Storage can be unavailable in private browsing. */ }
    return empty();
  });
  const [subject,setSubject]=useState(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const submitKey=useRef(eventId()), section=useRef(),saved=useRef();
  const [generated,setGenerated]=useState(false);
  useEffect(()=>{try{localStorage.setItem(store,JSON.stringify(form))}catch{}},[store,form]);
  useEffect(()=>{if(assessment?.completedAt)reload()},[assessment?.completedAt,reload]);
  if(!catalog.length)return children(null,legacy,[]);
  function change(patch){
    submitKey.current=eventId();setGenerated(false);setMessage("");setForm(old=>({...old,...patch}));
  }
  function open(item,mode,e){
    const current=catalog.find(s=>s.id===item.id);
    if(!current)return legacy(item,mode,e);
    if(form.parentWeeklyId){setMessage("دروس اليومية مرتبطة بالأسبوع. اختر خطة مستقلة لتعديل الدروس.");section.current.scrollIntoView();return}
    setSubject(current);
  }
  const selected=catalog.flatMap(s=>s.lessons).filter(l=>form.lessonIds.includes(l.id));
  const input={...form,availability:form.slots.map(s=>({...s,date:form.periodStart}))};
  const estimate=selectionEstimate(form.lessonIds,user.stream,data?.states,assessment);
  const groups=Object.fromEntries(selected.filter(l=>data?.bank?.[l.id]?.length).map(l=>[l.id,examGroup(data.bank[l.id],data.reports[l.id].history,form.examCount)]));
  let review,reason="";
  try{review=buildFocus(input,user.stream,data?.states,assessment,groups);reason=review.reason}
  catch(e){reason=e.message}
  async function send(plan){
    if(busy)return;
    setBusy(true);setMessage("");
    try{
      const result=await request(plan?"/plans/"+plan._id+"/preferences":"/plans",plan?{}:{form:input,eventId:submitKey.current});
      if(!plan)follow(preference(user),chosen(preference(user),data.plans)?._id||result.plan._id);
      reload();setMessage(plan?"تحدّث توزيع الأنشطة فقط.":"حُفظت الخطة.");
      if(!plan){setGenerated(true);saved.current.scrollIntoView({block:"start"})}
    }catch(e){setMessage(e.message)}
    finally{setBusy(false)}
  }
  return <>
    {children(subject,open,selected)}
    <section ref={section} className="pick-wrap">
      <div className="pick-card">
        <h2>اختيارات خطتك · {selected.length} درس</h2>
        {catalog.map(s=><button key={s.id} disabled={!!form.parentWeeklyId} className="map-link" onClick={()=>setSubject(s)}>{s.title} · {s.lessons.filter(l=>form.lessonIds.includes(l.id)).length} · تعديل</button>)}
        {form.parentWeeklyId&&<button className="map-link" onClick={()=>change({...empty(),parentWeeklyId:null})}>خطة مستقلة</button>}
        <p>{selected.map(l=>l.label).join("، ")||"افتح مادة وحدّد الدروس اللي بدك تدرسها."}</p>
        {Object.keys(groups).length>0&&<ExamCount value={form.examCount??review?.form.examCount??3} set={examCount=>change({examCount})}/>}
        {selected.length>0&&<Availability form={form} change={change}/>}
      </div>
      <aside className="pick-card plan-advice">
        <details open={expanded} onToggle={e=>{expand(e.currentTarget.open);try{localStorage.setItem(adviceKey,JSON.stringify(e.currentTarget.open))}catch{}}}>
          <summary>خلّينا نضبط خطتك · {!selected.length?"ابدأ باختيار الدروس":reason?"تحتاج تعديلًا":review?.tips.some(t=>/الحمل|اخترت/.test(t))?"الوقت كافٍ والتوزيع يحتاج تحسينًا":"مناسبة"}{selected.length>0&&" · "+(review?.minutes??estimate.minutes)+" د دراسة"}</summary>
          {!review&&selected.length>0&&<p>الوقت المطلوب تقديريًا · {estimate.minutes} دقيقة دراسة</p>}
          {!review&&estimate.lessons.some(l=>l.review)&&<p>أنهيت هذا الدرس سابقًا؛ جرّب أسئلة إضافية لتثبيت الفكرة.</p>}
          {review&&<><p>المتاح · {review.available===null?"ميزانية مفتوحة":review.available+" دقيقة"}</p>
          <p>المطلوب · {review.minutes} دقيقة دراسة{review.breaks.length?" و"+review.breaks.reduce((sum,b)=>sum+b.minutes,0)+" دقائق راحة":""}</p>
          {review.tips.filter(t=>!t.startsWith("خطتك قابلة")).map(t=><p key={t}>{t}</p>)}</>}
        </details>
        {error&&<button className="map-link" onClick={reload}>{error} · إعادة المحاولة</button>}
        {reason&&<p role="status">{selected.length?reason:"اختر درسًا على الأقل."}</p>}
        <button className="map-primary" disabled={!data||!!error||!!reason||busy||generated} onClick={()=>send()}>{busy?"جارٍ الحفظ…":generated?"✓ حُفظت الخطة":data?.plans.length?"إعادة التوليد كخطة جديدة":"توليد الخطة"}</button>
        <button className="map-link" onClick={()=>section.current.querySelector(".pick-card button:not(:disabled)")?.focus()}>تعديل الاختيارات</button>
      </aside>
      <div className="pick-results" ref={saved}>
        <p role="status">{message}</p>
        {data&&<SelectedPlans request={request} reload={reload} data={data} store={preference(user)} remove={async plan=>{
          if(busy||!confirm("حذف هذه الخطة؟ سيبقى تقدّم الدروس محفوظًا."))return;
          setBusy(true);
          try{await request("/plans/"+plan._id+"/remove",{});reload();change({})}catch(e){setMessage(e.message)}finally{setBusy(false)}
        }} refresh={send} linkDay={(plan,date)=>{
          change({...empty(),periodStart:date,goal:plan.form.goal,examDate:plan.form.examDate||"",parentWeeklyId:plan._id,lessonIds:plan.sessions.filter(s=>s.date===date).map(s=>s.lessonId)});
          section.current.scrollIntoView();
        }}/>}
      </div>
    </section>
    {subject&&<IndexDialog subject={subject} selected={form.lessonIds} states={data?.states||{}} set={lessonIds=>change({lessonIds})} close={()=>setSubject(null)} legacy={e=>{
      const original=subjects.find(s=>s.id===subject.id);setSubject(null);legacy(original,"edit",e);
    }}/>}
  </>;
}
