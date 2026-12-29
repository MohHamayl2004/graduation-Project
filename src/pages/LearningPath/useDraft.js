import {Places,useRemember} from "./cursor";
import {useContext,useEffect,useRef,useState} from "react";
import {useAuth} from "../../context/AuthContext";
import {eventId} from "../../services/eventId";

export function useDraft(name,empty){
  const {auth:{user}}=useAuth();
  const remember=useRemember(),places=useContext(Places),saved=places["study:"+name];
  const pending=useRef(null);
  function flush(){if(pending.current){remember(name,...pending.current);pending.current=null}}
  useEffect(()=>{window.addEventListener("pagehide",flush);return ()=>{window.removeEventListener("pagehide",flush);flush()}},[name]);
  const key="nipras.answer."+(user._id||user.id)+"."+name;
  const [initial]=useState(()=>{try{return saved!==undefined?saved:JSON.parse(sessionStorage.getItem(key))}catch{return null}});
  const [value,set]=useState(initial?.value??empty);
  const id=useRef(initial?.id||eventId());
  function clear(){pending.current=null;places["study:"+name]=null;remember(name,null);try{sessionStorage.removeItem(key)}catch{}}
  function save(next){
    const v=typeof next==="function"?next(value):next;
    id.current=eventId();
    try{sessionStorage.setItem(key,JSON.stringify({id:id.current,value:v}))}
    catch{if(!confirm("تعذّر حفظ المسودة. قد تفقد الإجابة عند المغادرة. متابعة؟"))return}
    const entry=[{id:id.current,value:v},Date.now()];
    pending.current=entry;places["study:"+name]=entry[0];
    setTimeout(()=>{if(pending.current===entry)flush()},650);
    set(v);
  }
  return [value,save,clear,id];
}
