import {Component,lazy,Suspense,useEffect,useMemo,useState,useRef} from "react";
import {Navigate,useLocation,useParams} from "react-router-dom";
import {boards,partsFor,unavailable} from "../../../shared/boards";
import {LessonTutor} from "../LearningPath/RateStudy";
import "./embedded.css";

const loadPlayer=()=>import("./Whiteboard");
class LoadGuard extends Component {
  state={error:false};
  static getDerivedStateFromError(){return {error:true}}
  render(){return this.state.error?<p role="alert">تعذّر تحميل السبورة. <button onClick={()=>window.location.reload()}>إعادة المحاولة</button></p>:this.props.children}
}

export default function BoardLesson({lesson,subject,save}){
  const {code}=useParams();
  const {search}=useLocation();
  if(!lesson){
    const id=Object.keys(boards).find(k=>partsFor(k).some(p=>p.code===code));
    const q=new URLSearchParams(search);
    if(id){q.set("lesson",id);q.set("board",code)}
    return <Navigate replace to={id?"/lectures?"+q:"/lectures"}/>;
  }
  return <Embedded key={search} {...{lesson,subject,save,search}}/>;
}
function Embedded({lesson,subject,save,search}){
  const parts=partsFor(lesson.id);
  const q=new URLSearchParams(search);
  const [selected,select]=useState(()=>parts.find(p=>p.code===q.get("board"))||parts.find((p,i)=>!lesson.board.parts[i].completed)||parts[0]);
  const [expanded,expand]=useState(false);
  const [heading,setHeading]=useState("");
  const [error,setError]=useState(false);
  const submitted=useRef(new Map());
  function record(index){
    const cursor=submitted.current.get(selected.code)??state.cursor;
    if(index!==cursor)return;
    submitted.current.set(selected.code,cursor+1);
    save({kind:"board",code:selected.code,index,boundary:index+1===to}).catch(()=>setError(true));
  }
  const Player=useMemo(()=>lazy(loadPlayer),[]);
  useEffect(()=>{
    const esc=e=>{if(e.key==="Escape")expand(false)};
    window.addEventListener("keydown",esc);
    return ()=>window.removeEventListener("keydown",esc);
  },[]);
  if(!selected)return <p>{unavailable}</p>;
  const i=parts.indexOf(selected),state=lesson.board.parts[i];
  const scoped=q.has("from")&&q.get("board")===selected.code;
  const from=scoped&&Number.isInteger(+q.get("from"))&&+q.get("from")>=0&&+q.get("from")<state.total?+q.get("from"):0;
  const to=scoped&&Number.isInteger(+q.get("to"))&&+q.get("to")>from&&+q.get("to")<=state.total?+q.get("to"):state.total;
  const start=state.cursor>=from&&state.cursor<to?state.cursor:from;
  const change=n=>{setHeading("");select(parts[n])};
  return <div className={"embedded-board"+(expanded?" expanded":"")}>
    <div className="board-menu">
      {parts.map((p,n)=><button key={p.code} disabled={n===i} onClick={()=>change(n)}>{p.title} · {lesson.board.parts[n].completed?"مكتمل":lesson.board.parts[n].cursor?"قيد التقدّم":"لم يبدأ"}</button>)}
      {parts.length>1&&<><button disabled={!i} onClick={()=>change(i-1)}>الجزء السابق</button><button disabled={i===parts.length-1} onClick={()=>change(i+1)}>الجزء التالي</button></>}
      <button onClick={()=>expand(!expanded)}>{expanded?"تصغير":"توسيع السبورة"}</button>
    </div>
    <small>يكتمل الجزء عند متابعة جميع الجمل بالترتيب بالصوت أو القراءة. {state.cursor} / {state.total}
    {scoped&&" · المطلوب في الجلسة من "+(from+1)+" إلى "+to}</small>
    {state.cursor<from&&<p>أكمل الجمل السابقة أولًا لحفظ تقدّم هذه الجلسة.</p>}
    {error&&<p role="alert">تعذّر حفظ التقدّم. <button onClick={()=>window.location.reload()}>استئناف من آخر حفظ</button></p>}
    <LoadGuard><Suspense fallback={<p>جارٍ تحميل السبورة…</p>}>
      <Player key={selected.code} code={selected.code} initial={selected.beats[start]} limit={to} onHeading={setHeading}
        onBeat={record}/>
    </Suspense></LoadGuard>
    <LessonTutor lesson={{...lesson,subject}} activity="board" context={[selected.title,heading].filter(Boolean).join(" · ")}/>
  </div>;
}
