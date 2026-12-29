import {rateOfChangeQuiz} from "../../src/data/quizzes/rateOfChange.js";
import QuizResult from "../models/QuizResult.js";
import { ministryQuizzes } from "../../src/data/quizzes/ministryUnitOne.js";
import { writtenLessons } from "../../src/data/quizzes/ministryUnitOneWritten.js";

const aliases=new Map();
export const legacySets={};
export const additional=[];
export function mergeMinistry(banks,keys){
  const seen=new Map();
  const rate=rateOfChangeQuiz.studyLessonId;
  const numbers=[];
  for(const q of rateOfChangeQuiz.questions){
    const original=Number(q.id.slice(1)),number=({q1:1,q4:6,q10:2})[q.id]??1100000+original;
    numbers.push(number);
    aliases.set(rateOfChangeQuiz.id+":"+q.id,{lessonId:rate,number});
    if(keys.has(number))continue;
    const item={number,original,legacy:true,exam:q.tag,prompt:q.stem,options:q.choices.map(c=>c.text)};
    keys.set(number,{...item,key:q.answer,solution:q.solution});
    if(q.tag.startsWith("وزاري"))banks.get(rate).push(item);
    else additional.push(item);
  }
  legacySets[rateOfChangeQuiz.id]={id:rate,numbers};
  for(const set of [...ministryQuizzes,...writtenLessons]){
    const id=set.studyLessonId;
    const items=banks.get(id)??[];
    banks.set(id,items);
    const numbers=[];
    for(const q of set.questions){
      const original=Number(q.id.slice(1));
      const code=1000000+Number(set.lesson.split("-")[1])*10000+(q.choices?0:5000)+original;
      // Reviewed crosswalk. #4 has different distractors, #11 different sittings.
      if(set.lesson==="1-1" && original<=33 && ![4,11].includes(original) && keys.has(original)
          && (!q.choices || q.answer===keys.get(original).key)){
        keys.get(original).alternate={lines:q.solution,note:q.note,key:q.answer};
        numbers.push(original);
        if(set.id)aliases.set(set.id+":"+q.id,{lessonId:id,number:original});
        continue;
      }
      const signature=JSON.stringify([id,q.stem.trim(),q.choices,q.figure,q.answer,q.solution,q.note,q.tag]);
      const number=seen.get(signature)??code;
      numbers.push(number);
      if(set.id)aliases.set(set.id+":"+q.id,{lessonId:id,number});
      if(seen.has(signature))continue;
      if(keys.has(number))throw Error("Duplicate ministry id "+number);
      seen.set(signature,number);
      const tag=q.tag.replace(/[٠-٩]/g,c=>"٠١٢٣٤٥٦٧٨٩".indexOf(c));
      const year=tag.match(/[0-9]{4}/)?.[0];
      const item={number,original,legacy:true,exam:q.tag,year,cycle:tag.replace(/وزاري|[0-9]{4}/g,"").trim(),
        prompt:q.stem,options:q.choices?.map(c=>c.text)??[],figure:q.figure,figureText:q.figureText};
      items.push(item);
      keys.set(number,{...item,key:q.answer,solution:q.solution,note:q.note});
    }
    if(set.id)legacySets[set.id]={id,numbers};
  }
}
export async function withPrevious(owner,records,lesson){
  const past=await QuizResult.find({owner,quizId:{$in:Object.keys(legacySets)}}).lean();
  for(const r of past)for(const a of r.answers){
    const q=aliases.get(r.quizId+":"+a.questionId);
    if(q&&(!lesson||lesson===q.lessonId))records.push({...q,answer:a.choice,correct:a.correct,createdAt:r.createdAt});
  }
  return records.sort((a,b)=>a.createdAt-b.createdAt);
}
export const thresholds={minimum:5,levels:[60,80,90]};
export function assess(rows){
  const unique=new Map();
  for(const r of rows){
    if(typeof r.correct!=="boolean"||!r.number)continue;
    const number=typeof r.number==="string"?r.number.replace(/^(practice|book|quiz):/,""):r.number;
    const key=r.lessonId+":"+number;
    const entry=unique.get(key)??{first:r.correct,errors:0,number:r.number};
    entry.last=r.correct;
    if(!r.correct)entry.errors++;
    unique.set(key,entry);
  }
  const items=[...unique.values()], total=items.length;
  const correct=items.filter(x=>x.last).length;
  const percent=n=>total?Math.round(100*n/total):null;
  const level=total<thresholds.minimum?null:thresholds.levels.filter(t=>100*correct>=total*t).length;
  return {total,correct,first:percent(items.filter(x=>x.first).length),accuracy:percent(correct),level,
    wrong:items.filter(x=>!x.last).map(x=>x.number),repeated:items.filter(x=>x.errors>1).map(x=>x.number)};
}

export function followUp(plan,performance,banks,history){
  const ids=[...new Set(plan.sessions.map(s=>s.lessonId))].filter(id=>performance[id]?.level!=null)
    .sort((a,b)=>performance[a].accuracy-performance[b].accuracy);
  const enrich=ids.filter(id=>performance[id].level===3&&banks.has(id));
  const lessonIds=ids.filter(id=>performance[id].level!==3||enrich.includes(id));
  const pools={},exhausted=[];
  for(const id of lessonIds){
    const questions=banks.get(id);
    if(!questions)continue;
    const prior=history[id]?.history||{};
    const fresh=questions.filter(q=>!prior[q.number]);
    const seen=new Set(),first=[],rest=[];
    for(const q of fresh){
      const key=q.year+"-"+(q.cycle||q.exam);
      (seen.has(key)?rest:first).push(q.number);
      seen.add(key);
    }
    if(!fresh.length)exhausted.push(id);
    const missed=questions.filter(q=>prior[q.number]?.last.correct===false).map(q=>q.number);
    pools[id]=[...new Set([...missed,...first,...rest,...(!fresh.length?questions.map(q=>q.number):[])])];
  }
  return {lessonIds,enrich,pools,exhausted};
}
