import {usePrefs} from "../../settings/provider";
import {Component,lazy,Suspense,useEffect,useMemo,useState,useRef} from "react";
import {createPortal} from "react-dom";
import {Navigate,useLocation,useParams} from "react-router-dom";
import {boards,partsFor,unavailable} from "../../../shared/boards";
import {VoiceSlot} from "../../voice/bridge";
import {apiRequest} from "../../services/api";
import {useAuth} from "../../context/AuthContext";
import BoardChat from "./BoardChat";
import "./embedded.css";

const loadPlayer=()=>import("./Whiteboard");
class LoadGuard extends Component {
  state={error:false};
  static getDerivedStateFromError(){return {error:true}}
  render(){return this.state.error?<div className="board-wait" role="alert">تعذّر تحميل السبورة. <button onClick={()=>window.location.reload()}>إعادة المحاولة</button> {this.props.back}</div>:this.props.children}
}

export default function BoardLesson({lesson,subject,save,back,next}){
  const {code}=useParams();
  const {search}=useLocation();
  if(!lesson){
    const id=Object.keys(boards).find(k=>partsFor(k).some(p=>p.code===code));
    const q=new URLSearchParams(search);
    if(id){q.set("lesson",id);q.set("board",code)}
    return <Navigate replace to={id?"/lectures?"+q:"/lectures"}/>;
  }
  return <Embedded key={search} {...{lesson,subject,save,search,back,next}}/>;
}
function Embedded({lesson,subject,save,search,back,next}){
  // Only the parts the server knows too: the site can be updated before it.
  const parts=partsFor(lesson.id).filter(p=>lesson.board?.parts.some(b=>b.code===p.code));
  const q=new URLSearchParams(search);
  const {p}=usePrefs();
  const [selected,select]=useState(()=>parts.find(p=>p.code===q.get("board"))||parts.find((p,i)=>!lesson.board.parts[i].completed)||parts[0]);
  const [error,setError]=useState(false);
  const {auth}=useAuth();
  const [slides,setSlides]=useState(0); // how many slides ended: the helper speaks up after each
  const [talks,setTalks]=useState(false); // the voice assistant, only where the server has it on
  useEffect(()=>{apiRequest("/voice",{headers:{Authorization:"Bearer "+auth.token}}).then(v=>setTalks(Boolean(v.enabled))).catch(()=>{})},[auth.token]);
  const submitted=useRef(new Map());
  function record(index){
    const cursor=submitted.current.get(selected.code)??state.cursor;
    if(index!==cursor)return;
    submitted.current.set(selected.code,cursor+1);
    save({kind:"board",code:selected.code,index,boundary:index+1===to}).catch(()=>setError(true));
  }
  const Player=useMemo(()=>lazy(loadPlayer),[]);
  if(!selected)return <p>{unavailable}</p>;
  const i=parts.indexOf(selected),state=lesson.board.parts[i];
  const scoped=q.has("from")&&q.get("board")===selected.code;
  const from=scoped&&Number.isInteger(+q.get("from"))&&+q.get("from")>=0&&+q.get("from")<state.total?+q.get("from"):0;
  const to=scoped&&Number.isInteger(+q.get("to"))&&+q.get("to")>from&&+q.get("to")<=state.total?+q.get("to"):state.total;
  const start=p.continueBoard&&state.cursor>=from&&state.cursor<to?state.cursor:from;
  const change=n=>select(parts[n]);
  const onward=!scoped&&parts[i+1]?{label:"الجزء الجاي",open:()=>change(i+1)}:next;
  // Outside the page, whose own containers would keep it from filling the window.
  return createPortal(<div className="embedded-board" dir="rtl"><div className="board-main">
    {parts.length>1&&<div className="board-menu">
      {parts.map((p,n)=><button key={p.code} disabled={n===i} onClick={()=>change(n)}>{p.title} · {lesson.board.parts[n].completed?"مكتمل":lesson.board.parts[n].cursor?"قيد التقدّم":"لم يبدأ"}</button>)}
    </div>}
    {scoped&&<small>المطلوب في الجلسة من {from+1} إلى {to}. {state.cursor<from&&"أكمل الجمل السابقة أولًا لحفظ تقدّم هذه الجلسة."}</small>}
    {error&&<p role="alert">تعذّر حفظ التقدّم. <button onClick={()=>window.location.reload()}>استئناف من آخر حفظ</button></p>}
    <LoadGuard back={back}><Suspense fallback={<p className="board-wait">جارٍ تحميل السبورة…</p>}>
      <Player key={selected.code} code={selected.code} initial={selected.beats[start]} limit={to}
        onBeat={record} onSlide={()=>setSlides(n=>n+1)} lead={back} next={onward}
        saved={<span className="board-saved" title="يكتمل الجزء عند متابعة جميع الجمل بالترتيب بالصوت أو القراءة">{state.completed?"مكتمل":"تقدّمك "+Math.round(state.cursor/state.total*100)+"٪"}</span>}/>
    </Suspense></LoadGuard>
    {talks&&<VoiceSlot lesson={lesson} subject={subject} part={selected} select={change} parts={parts}/>}
    </div>
    <BoardChat slides={slides} title={lesson.label+" · "+selected.title}/>
  </div>,document.body);
}
