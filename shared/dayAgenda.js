import {steps} from "./planSteps.js";
export function dayAgenda(data,today){
  const all=data.plans.flatMap(p=>steps(p,data).filter(x=>!data.plans.some(child=>child.form.parentWeeklyId===p._id&&child.sessions.some(s=>s.date===x.s.date&&s.lessonId===x.s.lessonId)))).filter(x=>!x.rest).sort((a,b)=>a.s.date.localeCompare(b.s.date)||(a.s.start||"").localeCompare(b.s.start||""));
  const rows=all.filter(x=>x.s.date===today),pending=rows.filter(x=>!x.done);
  const first=pending.find(x=>!x.lock)||pending[0];
  const late=[...new Map(all.filter(x=>!x.done&&x.s.date<today).map(x=>[JSON.stringify([x.s.lessonId,x.a.id,x.a.code,x.a.from,x.a.offsetMinutes,x.a.numbers]),x])).values()];
  return {all,rows,pending,first,late};
}
