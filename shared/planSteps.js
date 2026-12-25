// Resolve only against the signed-in student's plan snapshot.
export function steps(plan,data){
  const rows=[];
  plan.sessions.forEach((s,i)=>{
    const id=s.lessonId,m=data.marks.find(x=>x.id===id);
    const rate=m?.resources?.summary,since=Date.parse(plan.createdAt);
    const read=m?.readingOnly, book=m?.path?.match(/^\/(lesson|math-unit)\/(.+)$/);
    const finished=data.books.some(b=>b.lessonId===book?.[2]&&b.finishedAt);
    const passed=["completed","mastered"].includes(m?.state);
    for(const a of s.activities){
      const k=a.id;
      let phase="intro",done=m?.videoDone||m?.reported;
      if(read&&k!=="exam") done=s.review?m.readAt>=since:m.reported||finished;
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
      else if(!m?.hasVideo&&book){phase="book";done=finished}
      const lock=!m?"الدرس غير متاح":phase==="quiz"&&(!m.practice||m.hasVideo&&!m.videoDone)?"أكمل المشاهدة والتدريب أولًا":"";
      const query=new URLSearchParams({plan:plan._id,day:s.date,session:String(i),lesson:id,step:k});
      const url=(phase==="book"?m.path:"/lectures")+"?"+query;
      rows.push({s,i,a,phase,url,query:String(query),lock,done:!!done});
    }
    for(const b of plan.breaks||[])if(b.date===s.date&&b.start===s.end)rows.push({s,i,rest:b.minutes});
  });
  return rows;
}
export function resolveStep(rows,q){
  return rows.find(r=>!r.rest&&["plan","day","session","lesson","step"].every(k=>new URLSearchParams(r.query).get(k)===q.get(k)));
}
export function overview(rows,today){
  const work=rows.filter(r=>!r.rest);
  const pending=work.filter(r=>!r.done);
  const first=pending.find(r=>!r.lock)||pending[0];
  return {first,late:pending.find(r=>r.s.date<today),upcoming:pending.find(r=>r.s.date>=today),
    percent:work.length?Math.floor(100*(work.length-pending.length)/work.length):0};
}
