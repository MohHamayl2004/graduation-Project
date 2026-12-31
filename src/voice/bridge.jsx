import {createContext,useContext,useLayoutEffect,useState,useRef} from "react";

export const VoiceBridge=createContext(null);
export function useBridge(){
  const [slot,setSlot]=useState(null);
  const bridge=useRef({setSlot});
  return {bridge:bridge.current,slot};
}
export function VoiceSlot({lesson,subject,part,select,parts}){
  const bridge=useContext(VoiceBridge);
  useLayoutEffect(()=>{
    if(!bridge)return;
    bridge.lesson={lesson:lesson.id,title:lesson.label,subject,unit:lesson.unit,part:part.title,select:n=>{
      if(!parts[n-1])return false;
      select(n-1);return true;
    }};
    return ()=>{bridge.lesson=null};
  },[bridge,lesson,subject,part,select,parts]);
  return <div ref={bridge?.setSlot} className="nv-slot"/>;
}
export function useVoiceLesson(lesson,subject,unit,activity){
  const bridge=useContext(VoiceBridge);
  useLayoutEffect(()=>{
    if(!bridge)return;
    bridge.page={lesson:lesson.id,title:lesson.label,subject,unit,activity};
    return ()=>{bridge.page=null};
  },[bridge,lesson.id,lesson.label,subject,unit,activity]);
}
export function useVoiceBoard({page,pos,step,beat,lesson,audio,playing,started,finished,asking,solved,go,main,back,hold}){
  const bridge=useContext(VoiceBridge);
  useLayoutEffect(()=>{
    if(!bridge)return;
    const previous=lesson.steps.slice(0,pos.step+1).flatMap((s,i)=>s.beats.slice(0,i===pos.step?pos.beat:undefined)).slice(-3);
    bridge.board={
      context:{heading:page.heading,step:pos.step+1,sentence:pos.beat+1,
        explanation:started?beat.say:"لم يبدأ الشرح بعد",question:asking,
        previous:started?previous.map(b=>b.say).join(" "):"",
        equation:[...page.keep,...page.lines.map(l=>l.parts.filter(p=>p.on).map(p=>p.text).join(""))].slice(-4).join(" · ")},
      playing,
      release(){hold(false)},
      pause(){hold(true);audio.current?.pause()},
      run(command,part){
        if(command==="pause"){this.pause();return true}
        if(command==="part")return bridge.lesson?.select(part);
        if(command==="previous"&&!(pos.step||pos.beat)||command==="resume"&&(finished||asking&&!solved))return false;
        hold(false);
        if(command==="repeat")go(pos.step,pos.beat);
        else if(command==="previous")back();
        else if(command==="resume"){if(!playing&&!asking)main()}
        else return false;
        return true;
      }
    };
    return ()=>{bridge.board=null};
  });
  useLayoutEffect(()=>{if(solved||finished)bridge?.happy?.()},[solved,finished,bridge]);
  useLayoutEffect(()=>{if(playing)bridge?.teacherStarted?.()},[playing,bridge]);
}
