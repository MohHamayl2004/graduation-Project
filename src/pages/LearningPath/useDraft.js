import {useRef,useState} from "react";
import {useAuth} from "../../context/AuthContext";
import {eventId} from "../../services/eventId";

export function useDraft(name,empty){
  const {auth:{user}}=useAuth();
  const key="nipras.answer."+(user._id||user.id)+"."+name;
  const [initial]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(key))}catch{return null}});
  const [value,set]=useState(initial?.value??empty);
  const id=useRef(initial?.id||eventId());
  function clear(){try{sessionStorage.removeItem(key)}catch{}}
  function save(next){
    const v=typeof next==="function"?next(value):next;
    id.current=eventId();
    try{sessionStorage.setItem(key,JSON.stringify({id:id.current,value:v}))}
    catch{if(!confirm("تعذّر حفظ المسودة. قد تفقد الإجابة عند المغادرة. متابعة؟"))return}
    set(v);
  }
  return [value,save,clear,id];
}
