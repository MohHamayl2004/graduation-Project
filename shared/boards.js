import timings from "../src/data/boards/rateOfChangePart1.timings.json" with {type:"json"};

// Seconds at normal speed, measured from each chapter's MP3.
export function part(code,title,cues,durations,estimateMinutes=10){
  let seconds=0;
  const beats=[];
  for(const [id,track] of Object.entries(cues)){
    const step=Object.keys(cues).indexOf(id);
    track.starts.forEach((start,beat)=>beats.push({step,beat,start:seconds+start}));
    seconds+=durations?.[id]??0;
  }
  if(!seconds)beats.forEach((b,i)=>b.start=i*estimateMinutes*60/beats.length);
  return {code,title,beats,seconds,minutes:seconds?Math.ceil(seconds/60):estimateMinutes};
}
export const boards={"math-u1-l1":[part("1-1-p1","الجزء الأول · التعريف والحساب",timings,
  {story:112.64,definition:93.01,condition:49.437,example:166.235,"ministry-solved":131.259,recap:34.025})]};
export const partsFor=id=>boards[id]??[];
export const boardTitle="شرح السبورة";
export const unavailable="شرح السبورة لهذا الدرس سيُضاف قريبًا.";
export function boardActivities(id,activities,parts=partsFor(id)){
  return activities.flatMap(a=>a.id!=="explanation"?[a]:parts.map(p=>({
    ...a,id:"board",code:p.code,title:boardTitle+" · "+p.title+(p.seconds?"":" (تقدير)"),
    minutes:p.minutes,from:0,to:p.beats.length
  })));
}
export function boardRange(p,offset,minutes){
  const index=m=>p.beats.filter(b=>b.start<m*60).length;
  return {from:index(offset),to:index(offset+minutes)};
}
export function boardProgress(id,records={}){
  const parts=partsFor(id);
  if(!parts.length)return null;
  const states=parts.map(p=>{
    const {cursor=0,at}=records[p.code]||{};
    return {code:p.code,cursor,at,total:p.beats.length,completed:cursor===p.beats.length};
  });
  return {parts:states,completed:states.every(s=>s.completed),
    remaining:parts.reduce((n,p,i)=>n+(states[i].completed?0:Math.ceil(((p.seconds||p.minutes*60)-p.beats[states[i].cursor].start)/60)),0)};
}
export function advanceBoard(id,node,{code,index},now){
  const p=partsFor(id).find(p=>p.code===code);
  if(!p||!Number.isInteger(index)||index<0||index>=p.beats.length)return false;
  node.boards??={};
  const state=node.boards[code]??={cursor:0};
  if(index>state.cursor)return false;
  if(index===state.cursor){state.cursor++;state.at=+now}
  return true;
}
