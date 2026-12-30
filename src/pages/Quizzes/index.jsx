import {usePrefs} from "../../settings/provider";
import {SubjectList} from "../LearningPath/Trail";
import SubjectArt from "../StudyPlan/SubjectArt";
import {nameOf} from "../StudyPlan/course";
import {ArrowRight,ArrowLeft,Search} from "lucide-react";
import "../LearningPath/path.css";
import "./catalog.css";
import {useState} from "react";
import { Link, useSearchParams } from "react-router-dom";
import Sidebar from "../../components/layout/Sidebar";
import Navbar from "../../components/layout/Navbar";
import Footer from "../../components/layout/Footer";
import "./quizzes.css";

import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {Places} from "../LearningPath/cursor";
import RateStudy from "../LearningPath/RateStudy";
import "../StudyPlan/strip.css";

function Bank({params}){
  const {t,p}=usePrefs();
  const {data,error,reload}=useSelectedStudy();
  const cursor=useSelectedStudy("/cursor");
  const [filters,set]=useState({});
  const [limit,more]=useState(20);
  const [status,setStatus]=useState(params.get("status")||"");
  if(error)return <button onClick={reload}>{error} · حاول مجددًا</button>;
  if(!data)return <p>نحمّل الأسئلة…</p>;
  const legacy=data.legacySets[params.get("quiz")];
  const id=params.get("id")||legacy?.id||params.get("lesson")&&"math-u"+params.get("lesson").replace("-","-l");
  const direct=data.marks.find(m=>m.id===id&&data.bank[id]?.length);
  const subject=data.courses?.find(c=>c.id===(direct?.subjectId||params.get("subject")));
  if(!subject){
    const tests=Object.fromEntries((data.courses||[]).map(c=>{
      const marks=data.marks.filter(m=>m.subjectId===c.id);
      const quizzes=marks.filter(m=>m.quizSize);
      const completed=quizzes.filter(m=>m.quiz.count).length;
      return [c.id,{count:quizzes.length,completed,percent:Math.round(100*completed/(quizzes.length||1)),
        started:!!completed||marks.some(m=>data.reports[m.id]?.answered),
        bank:marks.reduce((n,m)=>n+(data.bank[m.id]?.length||0),0)}];
    }));
    return <><h1>{t("اختباراتي|My tests")}</h1><p className="qc-lead">{t("اختر المادة لاستعراض الاختبارات والأسئلة الوزارية.|Choose a subject to browse tests and past exams.")}</p>
      <SubjectList subjects={data.courses||[]} tests={tests}/></>;
  }
  const base="/quizzes?subject="+encodeURIComponent(subject.id);
  const marks=data.marks.filter(m=>m.subjectId===subject.id);
  const tab=params.get("tab")||(direct?"bank":marks.some(m=>m.quizSize)?"tests":"bank");
  const lesson=direct;
  const groups=marks.filter(m=>tab==="tests"?m.quizSize:data.bank[m.id]?.length);
  const matches=m=>(!filters.unit||m.unit===filters.unit)&&(!filters.id||m.id===filters.id)&&(!filters.search||[m.label,m.unit].join(" ").includes(filters.search.trim()));
  const history=(data.attempts||[]).filter(a=>marks.some(m=>m.id===a.lessonId&&matches(m)));
  const tabs=p.locale==="en"?{tests:"Lesson tests",bank:"Past exams",errors:"My mistakes",results:"Results"}:{tests:"اختبارات الدروس",bank:"الأسئلة الوزارية",errors:"مراجعة أخطائي",results:"نتائج محاولاتي"};
  return <>
    <Link className="qc-back" to="/quizzes"><ArrowRight size={18}/>العودة إلى جميع المواد</Link>
    <header className="qc-head"><SubjectArt id={subject.id}/><div><small>اختباراتي</small><h1>{nameOf(subject)}</h1></div></header>
    {!marks.some(m=>m.quizSize||data.bank[m.id]?.length)?<p className="lp-empty">سيتم إضافة الاختبارات قريبًا</p>:<>
    <nav className="study-strip qc-tabs">{Object.entries(tabs).map(([key,title])=><Link key={key} aria-current={tab===key?"page":undefined} to={base+"&tab="+key}>{title}</Link>)}</nav>
    {lesson?<Places.Provider value={cursor.data||{}}>
      {cursor.data||cursor.error?<RateStudy key={id+tab+params.get("quiz")} lesson={lesson} additional={params.get("quiz")==="rate-of-change"} phase="exam" initialFilter={tab==="errors"?"أخطأت فيها سابقًا":params.get("status")||""} group={legacy?.id===id?legacy.numbers:undefined}/>:<p>نستعيد محاولتك…</p>}
    </Places.Provider>:<>
    <div className="qc-filters"><label>بحث<span><Search size={18}/><input type="search" placeholder="ابحث عن درس أو وحدة" value={filters.search||""} onChange={e=>set({...filters,search:e.target.value})}/></span></label>{Object.entries({unit:"الوحدة",id:"الدرس"}).map(([k,title])=>{
      const list=groups.filter(m=>k!=="id"||!filters.unit||filters.unit===m.unit);
      return list.length>0&&<label key={k}>{title} <select value={filters[k]||""} onChange={e=>set({...filters,...(k==="unit"?{id:""}:{}),[k]:e.target.value})}>
        <option value="">الكل</option>{[...new Set(list.map(m=>m[k]))].map(v=><option key={v} value={v}>{k==="id"?list.find(m=>m.id===v).label:v}</option>)}
      </select></label>
    })}{tab==="bank"&&groups.length>0&&<label>حالة السؤال <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">الكل</option><option>غير محلولة</option><option>أخطأت فيها سابقًا</option></select></label>}</div>
    {tab==="tests"&&subject.id==="math"&&data.legacySets["rate-of-change"]&&<Link className="study-strip" to="/quizzes?quiz=rate-of-change">تدريب إضافي · متوسط التغير · كراسة الكامل</Link>}
    {tab==="results"&&<section><h2>سجل المحاولات · {history.length}</h2>
      {!history.length&&<p>لا توجد محاولات محفوظة بعد.</p>}
      {history.slice(0,limit).map((a,i)=><article key={i} className="study-strip">
        <strong>{data.marks.find(m=>m.id===a.lessonId)?.label}</strong>
        {typeof a.number==="number"?"سؤال "+(a.number%1000):a.number.startsWith("quiz:")?"اختبار":a.number.startsWith("book:")?"نشاط كتاب":"تدريب"} · {a.correct==null?"دون تصحيح":a.correct?"✓ صحيحة":"تحتاج مراجعة"}
        <small>{new Date(a.createdAt).toLocaleString("ar-PS")}</small></article>)}
      {history.length>limit&&<button className="lp-btn" onClick={()=>more(limit+20)}>عرض المزيد</button>}
    </section>}
    {tab!=="results"&&<div className="qc-units">{[...new Set(groups.map(m=>m.unit))].map(unit=>{
      const list=groups.filter(m=>m.unit===unit&&matches(m)).filter(m=>{
        if(tab==="tests")return true;
        const r=data.reports[m.id];
        if(tab==="errors"||status==="أخطأت فيها سابقًا")return Object.values(r.history).some(x=>x.missed);
        return status!=="غير محلولة"||r.answered<data.bank[m.id].length;
      });
      return list.length?<section key={unit}><h2>{unit}</h2><div className="bank-list">{list.map(m=>{
        const test=tab==="tests",r=data.reports[m.id];
        const total=test?m.quizSize:data.bank[m.id].length;
        const answered=test?(m.quiz.count?total:Object.keys(cursor.data?.["study:"+m.id+"quiz"]?.value||{}).length):r.answered;
        const url=test?"/lectures?lesson="+m.id+"&activity=quiz":base+"&tab="+tab+"&id="+m.id+(tab==="bank"&&status?"&status="+encodeURIComponent(status):"");
        const locked=test&&(!m.practice||m.board&&!m.board.completed&&!["completed","mastered"].includes(m.state));
        return <Link className="bank-tile" key={m.id} to={url}>
          <strong>{m.label}</strong><span>{total} سؤال · أجبت عن {answered} · المتبقي {total-answered}</span>
          <progress max={total} value={answered}/><small>{test?m.quiz.count:r.attempts} محاولة {!test&&r.correct+r.wrong>0&&"· الدقة "+Math.round(100*r.correct/(r.correct+r.wrong))+"٪"}</small>
          <b>{locked?"أكمل متطلبات الدرس":answered===total?"راجع الحل":answered?"تابع الحل":"ابدأ الحل"}<ArrowLeft size={18}/></b>
        </Link>
      })}</div></section>:null;
    })}</div>}
    </>}
    </>}
  </>;
}

export default function Quizzes() {
  const [params] = useSearchParams();
  return <div className="app-screen bg-surface text-ink" dir="rtl">
    <div className="mx-auto flex h-full max-w-[1600px]">
      <Sidebar activeItem="quizzes" />
      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar searchPlaceholder="ابحث عن موضوع أو سؤال أو ملاحظة..." showAvatar />
        <main className="lp-main qc-main">
          <div className="lp-wrap">

            <Bank key={params.toString()} params={params}/>
          </div>
        </main>
        <Footer />
      </div>
    </div>
  </div>;
}
