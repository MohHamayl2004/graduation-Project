import {partsFor,boardTitle,unavailable,boardRange} from "./boards.js";
// Resolve only against the signed-in student's plan snapshot.
export function steps(plan,data){
  const rows=[];
  plan.sessions.forEach((s,i)=>{
    const id=s.lessonId,m=data.marks.find(x=>x.id===id);
    const rate=m?.resources?.summary,since=Date.parse(plan.createdAt);
    const read=m?.readingOnly, book=m?.path?.match(/^\/(lesson|math-unit)\/(.+)$/);
    const finished=data.books.some(b=>b.lessonId===book?.[2]&&b.finishedAt);
    const passed=["completed","mastered"].includes(m?.state);
    const hasBoard=s.activities.some(a=>a.id==="board");
    for(const original of s.activities){
      if(hasBoard&&["explanation","video"].includes(original.id))continue;
      let a=original;
      const k=a.id;
      let phase="intro",done=false;
      const legacy=["explanation","video"].includes(k);
      const parts=partsFor(id);
      const part=parts.find(p=>p.code===a.code)??parts[0];
      const isBoard=legacy||k==="board";
      if(isBoard){
        const state=m?.board?.parts.find(p=>p.code===part?.code);
        const total=a.totalMinutes||a.minutes;
        const range=legacy&&part?boardRange(part,(a.offsetMinutes||0)*part.minutes/total,a.minutes*part.minutes/total):{};
        a={...a,...range,code:part?.code,legacy,title:part?boardTitle+" · "+part.title:unavailable};
        done=!!(state&&state.cursor>=a.to);
      }
      else if(read&&k!=="exam") done=s.review?m.readAt>=since:m.reported||finished;
      else if(k==="practice"||k==="quiz"){
        phase=k;
        done=k==="quiz"?(s.review?m?.quiz?.at>=since:passed):(s.review?m?.training?.at>=since:m?.practice);
      }else if(k==="example"&&book){phase="book";done=finished}
      else if(k==="summary"&&rate){phase="summary";done=s.review?plan.summaryReviewed:data.rate.summary}
      else if(k==="exam"){
        phase="exam";
        done=a.numbers?.length&&a.numbers.every(n=>data.bank?.[id]?.includes(n)&&
          plan.attempted?.includes(n));
      }
      else if(k==="summary"&&!rate){phase="practice";done=s.review?m?.training?.at>=since:m?.practice}
      else if(!m?.board&&book){phase="book";done=finished}
      const lock=isBoard&&!part?"عدّل النشاط من خطتي الدراسية":!m?"الدرس غير متاح":phase==="quiz"&&(!m.practice||!passed&&m.board&&!m.board.completed)?"أكمل شرح السبورة والتدريب أولًا":"";
      const query=new URLSearchParams({plan:plan._id,day:s.date,session:String(i),lesson:id,step:k});
      if(isBoard&&part){
        query.set("board",part.code);
        query.set("from",String(a.from));query.set("to",String(a.to));
      }
      const url=(phase==="book"?m.path:"/lectures")+"?"+query;
      rows.push({s,i,a,phase,url,query:String(query),lock,done:!!done});
    }
    for(const b of plan.breaks||[])if(b.date===s.date&&b.start===s.end)rows.push({s,i,rest:b.minutes});
  });
  return rows;
}
export function resolveStep(rows,q){
  return rows.find(r=>!r.rest&&(!q.has("board")||r.a.code===q.get("board"))&&["plan","day","session","lesson","step"].every(k=>new URLSearchParams(r.query).get(k)===q.get(k)));
}
export function overview(rows,today){
  const work=rows.filter(r=>!r.rest);
  const pending=work.filter(r=>!r.done);
  const first=pending.find(r=>!r.lock)||pending[0];
  return {first,late:pending.find(r=>r.s.date<today),upcoming:pending.find(r=>r.s.date>=today),
    percent:work.length?Math.floor(100*(work.length-pending.length)/work.length):0};
}

// Completion depends on assigned activities. Accuracy only determines the recommendation.
export function evaluationStages(rows,today){
  const work=rows.filter(r=>!r.rest);
  const complete=list=>list.length>0&&list.every(r=>r.done);
  const finished=new Set(work.map(r=>r.s.lessonId));
  const days=new Set(work.map(r=>r.s.date));
  for(const r of work){
    if(!r.done){
      finished.delete(r.s.lessonId);
      if(r.s.date>=today)days.delete(r.s.date);
    }
  }
  return {complete:complete(work),finished,days};
}
