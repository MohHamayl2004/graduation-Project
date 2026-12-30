import {usePrefs} from "../../settings/provider";
import {createContext,useContext,useEffect,useCallback,useRef} from "react";
import {Navigate,useLocation} from "react-router-dom";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {useAuth} from "../../context/AuthContext";
import {apiRequest} from "../../services/api";

export const Places=createContext({});
export function Resume(){
  const {p:{resume}}=usePrefs();
  const {data,error}=useSelectedStudy("/cursor");
  if(!data&&!error)return <p dir="rtl">نستعيد مكانك…</p>;
  const path=resume&&data?.["study:last"]?.path;
  return <Navigate replace to={typeof path==="string"&&/^\/(lectures\?|lesson\/|math-unit\/)/.test(path)?path:"/lectures"}/>;
}
export function useRemember(){
  const {auth}=useAuth();
  return useCallback((key,value,stamp=Date.now())=>{
    apiRequest("/selected-study/cursor",{method:"POST",keepalive:true,headers:{Authorization:"Bearer "+auth.token},
      body:JSON.stringify({key:"study:"+key,value,stamp})}).catch(()=>window.dispatchEvent(new Event("nipras:sync-error")));
  },[auth.token]);
}
export function usePlace(enabled,phase){
  const remember=useRemember();
  const {pathname,search}=useLocation();
  const previous=useContext(Places)["study:last"];
  const saved=usePrefs().p.resume?previous:null;
  const restored=useRef(false);
  useEffect(()=>{
    if(!enabled)return;
    const query=new URLSearchParams(search);
    if(phase)query.set("activity",phase);
    const path=pathname+"?"+query;
    const main=document.querySelector(".lp-main");
    let timer,dirty=false,scroll=0,stamp=Date.now();
    function save(){if(dirty){remember("last",{path,scroll},stamp);dirty=false}}
    function update(){
      dirty=true;stamp=Date.now();scroll=main?.scrollTop||0;
      clearTimeout(timer);timer=setTimeout(save,650);
    }
    let observer;
    const frame=requestAnimationFrame(()=>{
      if(!restored.current&&main&&phase==="summary"&&saved?.path===path&&saved.scroll>0&&!main.querySelector(".rate-study")){
        observer=new MutationObserver(()=>{
          if(!main.querySelector(".rate-study"))return;
          observer.disconnect();
          main.scrollTop=saved.scroll;
          restored.current=true;
          update();
        });
        observer.observe(main,{childList:true,subtree:true});
        return;
      }
      if(!restored.current&&main&&phase==="summary"&&saved?.path===path)main.scrollTop=saved.scroll;
      restored.current=true;
      update();
    });
    main?.addEventListener("scroll",update);
    window.addEventListener("pagehide",save);
    return ()=>{observer?.disconnect();cancelAnimationFrame(frame);clearTimeout(timer);main?.removeEventListener("scroll",update);window.removeEventListener("pagehide",save);save()};
  },[enabled,phase,pathname,search,remember,saved]);
}
