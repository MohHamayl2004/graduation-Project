import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";

export function useSelectedStudy(path = "") {
  const {auth} = useAuth();
  const token = auth?.token;
  const [data,setData] = useState(null);
  const [error,setError] = useState("");
  const [version,setVersion] = useState(0);
  const reload = useCallback(()=>setVersion(v=>v+1),[]);
  const request = useCallback((suffix,body,signal)=>apiRequest("/selected-study"+suffix,{
    headers:{Authorization:"Bearer "+token}, signal,
    ...(body ? {method:"POST",body:JSON.stringify(body)} : {})
  }),[token]);
  useEffect(()=>{
    if(!token) return;
    const controller = new AbortController();
    setError("");
    request(path,null,controller.signal).then(value=>{
      if (!controller.signal.aborted) setData({token,value,path});
    }).catch(e=>{if(!controller.signal.aborted) setError(e.message)});
    return ()=>controller.abort();
  },[token,request,path,version]);
  return {data:data?.token===token&&data?.path===path?data.value:null,error,reload,request};
}
