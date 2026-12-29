import {useState,useEffect,useRef,useLayoutEffect} from "react";
import {createPortal} from "react-dom";
import {useLocation,useNavigate} from "react-router-dom";
import {Minus,Mic,Send,Settings,Square,Volume2,VolumeX,X,EyeOff,MessageCircle} from "lucide-react";
import TeacherAvatar from "../character-engine/TeacherAvatar";
import {apiRequest} from "../services/api";
import MathText from "../pages/Quizzes/MathText";
import {Conversation} from "./conversation";
import "../pages/Quizzes/quizzes.css";
import "./panel.css";

const labels={recording:"سامعك…",idle:"جاهز",listening:"بسمعك…",connecting:"جارٍ الاتصال…",thinking:"بفكّر…",speaking:"بحكي",error:"تعذّر الاتصال"};
const english={recording:"Hearing you…",idle:"Ready",listening:"Listening…",connecting:"Connecting…",thinking:"Thinking…",speaking:"Speaking",error:"Unavailable"};
const defaults={language:"ar",voice:"Puck",sound:true,volume:.8,hidden:false};
function Avatar({session,phase,happy,paused}){
  const [failed,fail]=useState(false);
  const state=phase==="recording"?"listening":phase==="error"?"encouraging":phase==="connecting"?"thinking":phase==="idle"&&happy?"celebrating":phase;
  if(failed)return <MessageCircle/>;
  return <TeacherAvatar state={state} framing="portrait" label="نبراس" paused={paused} sleepWhenPaused onError={()=>fail(true)}
    onFrame={(_,time,{face})=>{
      const energy=session.sound.energy();
      face.setSpeech({playing:energy>0,energy,playbackTime:session.sound.out?.currentTime||time});
    }}/>;
}
function useCommands(bridge,session,setHappy){
  const route=useLocation(), navigate=useNavigate(),trail=useRef([]),pending=useRef();
  useLayoutEffect(()=>{
    const url=route.pathname+route.search;
    if(trail.current.at(-1)!==url)trail.current=[...trail.current.slice(-12),url];
    if(pending.current){
      const {resolve,target,timer}=pending.current;
      clearTimeout(timer);pending.current=null;
      resolve(target===url);
    }
    bridge.current=()=>{
      const q=new URLSearchParams(route.search),b=bridge.lesson;
      return {path:route.pathname,query:q.toString(),subject:q.get("subject"),lesson:q.get("lesson")||q.get("id"),
        activity:q.get("activity")||q.get("tab")||q.get("step"),...bridge.page,
        ...(b?{lesson:b.lesson,title:b.title,subject:b.subject,board:{...bridge.board?.context,part:b.part}}:{})};
    };
    bridge.execute=async action=>{
      if(["navigate","back"].includes(action.command)){
        const target=action.command==="back"?trail.current.at(-2):action.url;
        if(!target||!/^\/(dashboard|settings|analysis|lectures|lesson|math-unit|book|progress|study-plan|quizzes|ai-tutor|resume)([/?]|$)/.test(target)||target.includes(".."))return false;
        if(url===target&&target!=="/dashboard?view=overdue")return true;
        return new Promise(resolve=>{
          const timer=setTimeout(()=>{pending.current=null;resolve(false)},4500);
          pending.current={resolve,timer,target};
          navigate(target,{state:{niprasVoice:true}});
        });
      }
      if(!bridge.board||action.lesson!==bridge.lesson?.lesson)return false;
      session.control=true;
      try{return await bridge.board.run(action.command,action.part)}
      finally{session.control=false}
    };
  },[bridge,route,navigate,session]);
  useEffect(()=>{
    let timer;
    bridge.happy=()=>{setHappy(true);clearTimeout(timer);timer=setTimeout(()=>setHappy(false),2500)};
    bridge.teacherStarted=()=>{if(!session.control&&!session.silent&&(session.live||session.pending||session.sound.sources.size))session.stop()};
    return ()=>{clearTimeout(timer);clearTimeout(pending.current?.timer);delete bridge.happy;delete bridge.teacherStarted};
  },[bridge,session,setHappy]);
}
export default function Assistant({auth,slot,bridge,legacy,menuRequest}){
  const [open,show]=useState(false),[settings,toggle]=useState(false),[draft,type]=useState(""),[happy,setHappy]=useState(false);
  const [state,render]=useState(null),[prefs,setPrefs]=useState(defaults),[notice,warn]=useState("");
  const [session]=useState(()=>new Conversation(auth.token,bridge,render));
  const {phase,live,unfinished,connected,messages,error,notice:audioNote}=state||session.state;
  const log=useRef(),saves=useRef(Promise.resolve()),changed=useRef(false);
  const en=prefs.language==="en",busy=!["idle","error"].includes(phase);
  useCommands(bridge,session,setHappy);
  useEffect(()=>{
    const controller=new AbortController();
    session.configure(defaults);
    apiRequest("/voice",{headers:session.headers,signal:controller.signal}).then(({prefs})=>{
      if(!changed.current&&!controller.signal.aborted){session.configure(prefs);setPrefs(prefs)}
    }).catch(e=>{if(!controller.signal.aborted)warn("تعذّر تحميل تفضيلاتك")});
    const stop=()=>{if(document.hidden&&session.live)session.stop()};
    document.addEventListener("visibilitychange",stop);
    return ()=>{controller.abort();session.stop();session.sound.dispose();document.removeEventListener("visibilitychange",stop)};
  },[session]);
  useEffect(()=>{if(menuRequest)show(true)},[menuRequest]);
  useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[messages,open,slot]);
  function change(update,persist=true){
    changed.current=true;
    const next={...prefs,...update};
    setPrefs(next);session.configure(next);
    if(persist)saves.current=saves.current.then(()=>apiRequest("/voice",{headers:session.headers,method:"PUT",body:JSON.stringify(next)}))
      .then(()=>warn("")).catch(()=>warn("ما قدرنا نحفظ الإعدادات"));
  }
  function close(stop){
    if(stop)session.stop();
    show(false);toggle(false);
  }
  const avatar=<span className="nv-avatar"><Avatar session={session} phase={phase} happy={happy} paused={!busy&&!happy}/></span>;
  const panel=<aside lang={prefs.language} dir={en?"ltr":"rtl"} className={slot?"nv-board":"nv-float"+(legacy?" nv-tutor":"")} aria-label="مساعد نبراس">
    {!open?<div className="nv-mini">{live&&<button className="nv-end" onClick={()=>session.stop()}><Square/>{en?"End call":"إنهاء المكالمة"}</button>}<button className="nv-start" onClick={()=>{show(true);if(prefs.hidden)change({hidden:false})}} aria-label="فتح مساعد نبراس">
      {prefs.hidden||legacy?<MessageCircle size={20}/>:avatar}
      {(!prefs.hidden||slot)&&<span>{en?"Nipras":"نبراس"}{slot&&(en?" · Ask about this step":" · اسأل عن هاي الخطوة")}</span>}
    </button></div>:<div className="nv-panel">
      <header>{avatar}<div><strong>{en?"Nipras":"نبراس"}</strong>
        <small role="status" data-phase={phase}>{connected?"● ":""}{(en?english:labels)[phase]}</small></div>
        <button aria-label={en?"Preferences":"الإعدادات"} aria-expanded={settings} onClick={()=>toggle(!settings)}><Settings/></button>
        <button aria-label={en?"Minimize":"تصغير"} onClick={()=>close(false)}><Minus/></button>
        <button aria-label={en?"Close":"إغلاق"} onClick={()=>close(true)}><X/></button>
      </header>
      {settings&&<div className="nv-prefs">
        <select aria-label="اللغة" value={prefs.language} onChange={e=>change({language:e.target.value})}><option value="ar">عربية فلسطينية</option><option value="en">English</option></select>
        <select aria-label="الصوت" value={prefs.voice} onChange={e=>change({voice:e.target.value})}><option value="Puck">{en?"Male":"ذكوري"} · Puck</option><option value="Kore">{en?"Female":"أنثوي"} · Kore</option></select>
        <label>{en?"Volume":"مستوى الصوت"} <input type="range" min="0" max="1" step=".05" value={prefs.volume}
          onChange={e=>change({volume:+e.target.value},false)} onPointerUp={e=>change({volume:+e.currentTarget.value})} onKeyUp={e=>change({volume:+e.currentTarget.value})} onBlur={e=>change({volume:+e.currentTarget.value})}/></label>
        <button onClick={()=>{change({hidden:true});close(true)}}><EyeOff/>{en?"Hide":"إخفاء الشخصية"}</button>
        <small>{en?"Questions and relevant study context go to Gemini. Muting stops playback only.":"يُرسل سؤالك وسياق الدراسة اللازم إلى Gemini. الكتم يوقف التشغيل فقط."}</small>
      </div>}
      <div className="nv-messages" ref={log} role="log">
        <p>{en?"Hi! I’m Nipras. Ask me about your lesson, or tell me where you’d like to go.":"أهلًا! أنا نبراس، مساعدك الشخصي. فيك تسألني عن درسك، أو تحكيلي وين بدك نروح بالموقع."}</p>
        {messages.map((m,i)=><p key={i} dir="auto" data-user={m.role==="user"}>{m.text?<MathText>{m.text}</MathText>:"🎙 …"}</p>)}
      </div>
      {unfinished&&(!busy||phase==="listening")&&<button className="nv-continue" onClick={()=>session.ask(en?"Finish the previous explanation from the last sentence, including the result.":"كمّل من آخر جملة بدون تكرار واذكر النتيجة النهائية.")}>{en?"Continue explanation":"كمّل الإجابة من وين وقفت"}</button>}
      {(notice||audioNote)&&<small>{notice||audioNote}</small>}
      {error&&<div role="alert">{error} <button onClick={()=>session.ask(session.last)}>{en?"Retry":"إعادة المحاولة"}</button></div>}
      {slot&&<button className="nv-continue" onClick={()=>{session.stop();bridge.board?.run("resume")}}>{en?"Continue lesson":"متابعة الشرح"}</button>}
      <form onSubmit={e=>{e.preventDefault();if(draft.trim()){session.ask(draft.trim());type("")}}}>
        <input maxLength={1800} dir="auto" placeholder={en?"Ask Nipras…":"اسأل نبراس…"} value={draft} onChange={e=>type(e.target.value)}/>
        <button disabled={!draft.trim()} aria-label={en?"Send":"إرسال السؤال"}><Send/></button>
      </form>
      <footer>
        <button className={live?"nv-end":""} aria-pressed={!!live} onClick={()=>live?session.stop():session.startLive()}>
          {live?<Square/>:<Mic/>}{live?(en?"End call":"إنهاء المكالمة"):(en?"Talk":"احكي")}</button>
        <button aria-label={en?"Sound":"الرد الصوتي"} aria-pressed={prefs.sound} onClick={()=>change({sound:!prefs.sound})}>{prefs.sound?<Volume2/>:<VolumeX/>}</button>
        {!live&&<button disabled={!busy} onClick={()=>session.stop()}><Square/>{en?"Stop":"إيقاف"}</button>}
        {live&&<small role="status"><Mic size={15}/>{en?"Mic on":"الميكروفون شغّال"}</small>}
      </footer>
    </div>}
  </aside>;
  return slot?createPortal(panel,slot):<>{!open&&!live&&legacy}{panel}</>;
}
