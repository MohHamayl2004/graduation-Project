import {withPrevious,assess,legacySets,followUp,additional} from "../services/studyEvidence.js";
import {steps,evaluationStages} from "../../shared/planSteps.js";
import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import { buildFocus, complete, examGroup } from "../../shared/focusedPlan.js";
import { pathView } from "../services/learningPath.js";
import { context } from "./pathRoutes.js";
import LessonBookProgress from "../models/LessonBookProgress.js";
import LearningAssessment from "../models/LearningAssessment.js";
import { FocusPlan, RateAttempt, scope, rateScope, requireRate, banks, bankIds, examLesson, grade, explain, validateEvent, performanceFor, RATE } from "../services/focusedStudy.js";

import {localDate,localClock} from "../../shared/learningMap.js";
import {validDate,timeMinutes} from "../../shared/studyPlanRules.js";
import mongoose from "mongoose";
const cursorSchema=new mongoose.Schema({owner:mongoose.Schema.Types.ObjectId,stream:String,key:String,value:String,stamp:Number});
cursorSchema.index({owner:1,stream:1,key:1},{unique:true});
const Cursor=mongoose.model("StudyCursor",cursorSchema);
function stages(plan,marks,books,records){
  plan.attempted=records.filter(r=>r.planId===String(plan._id)).map(r=>r.number);
  const rate={summary:records.some(r=>r.lessonId===RATE&&r.number===0)};
  return evaluationStages(steps(plan,{marks,books,rate,bank:bankIds}),localDate());
}
const router = Router();
router.use((req,res,next)=>{ res.set("Cache-Control","private, no-store"); next(); });
const invalid = message => new ApiError(400,"INVALID_PLAN",message);
async function evidence(user) {
  const ctx = await context(user);
  const catalog=pathView(ctx).subjects;
  const lessons=catalog.flatMap(s=>s.units.flatMap(u=>u.lessons.map(l=>({...l,subjectId:s.id}))));
  const states = Object.fromEntries(lessons.map(l=>[l.id,l.state]));
  const marks = lessons.map(l=>{
    const attempts = ctx.record.nodes[l.id]?.history || [];
    const results = kind => {
      const list = attempts.filter(a=>a.kind===kind);
      return {at:list.at(-1)?.at,count:list.length,first:list[0]?.feedback.score,last:list.at(-1)?.feedback.score,
        best:list.length ? list.reduce((n,a)=>Math.max(n,a.feedback.score),0) : null,
        reviews:list.filter(a=>a.review).map(a=>a.feedback.score)};
    };
    return { subjectId:l.subjectId,quizSize:l.questions.length,results:attempts.flatMap(a=>(a.items||[]).map(x=>({...x,lessonId:l.id,planId:a.planId,session:a.session,createdAt:a.at}))), id:l.id, label:l.label, unit:l.unit, subject:l.subject, state:l.state, practice:l.practice, readingReviews:l.readingReviews,
      resources:l.resources,path:l.path,readingOnly:!l.questions.length,reported:l.reported,readAt:ctx.record.nodes[l.id]?.readingReviews?.at(-1)?.at,
      board:l.board, score:l.score, training:results("practice"), quiz:results("quiz") };
  });
  return { states, marks, courses:catalog.map(({id,title})=>({id,title})) };
}
router.get("/cursor",asyncHandler(async(req,res)=>{
  const rows=await Cursor.find(scope(req.user)).lean();
  res.json(Object.fromEntries(rows.map(r=>[r.key,JSON.parse(r.value)])));
}));
router.post("/cursor",asyncHandler(async(req,res)=>{
  const {key,value,stamp}=req.body||{};
  if(typeof key!=="string"||!/^study:[a-zA-Z0-9_.-]{1,140}$/.test(key)||typeof value==="undefined"||
    JSON.stringify(value).length>12000||!Number.isSafeInteger(stamp)||stamp>Date.now()+60000)throw invalid("موضع غير صالح");
  const where={...scope(req.user),key};
  try{
    await Cursor.updateOne({...where,stamp:{$lte:stamp}},{$set:{value:JSON.stringify(value),stamp}},{upsert:true});
  }catch(e){if(e.code!==11000)throw e}
  res.json({ok:true});
}));
function bookResults(books){
  const results=[];
  for(const book of books){
    for(const a of book.attempts||[]){
      const assessment=book.lessonId==="unit-1:assessment";
      const code=assessment?a.activityId.split(":")[0]:book.lessonId.replace("unit-1:","");
      const lessonId="math-u"+code.replace("-","-l");
      results.push({lessonId,planId:a.planId,session:a.session,number:"book:"+(assessment?a.activityId.slice(code.length+1):a.activityId),correct:a.correct,createdAt:a.at});
    }

  }
  return results;
}
export async function studySnapshot(user){
  const [progress,plans,records,books,assessment] = await Promise.all([
    evidence(user),FocusPlan.find(scope(user)).sort({_id:-1}).lean(),
    user.stream==="scientific" ? RateAttempt.find({owner:user._id}).sort({createdAt:1,_id:1}).lean() : [],
    LessonBookProgress.find({owner:user._id}).select("lessonId finishedAt lastPage bookLeaf attempts").lean(),
    LearningAssessment.findOne({owner:user._id}).select("completedAt").lean()
  ]);
  if(user.stream==="scientific")await withPrevious(user._id,records);
  const results=progress.marks.flatMap(m=>m.results);
  results.push(...bookResults(books));
  for(const book of books)delete book.attempts;
  for(const m of progress.marks)delete m.results;
  const scores=[...records.filter(r=>r.number),...results].sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  const report=rows=>Object.fromEntries(progress.marks.map(m=>[m.id,assess(rows.filter(r=>r.lessonId===m.id))]));
  const subjects=Object.fromEntries([...new Set(progress.marks.map(m=>m.subject))].map(subject=>{
    const ids=new Set(progress.marks.filter(m=>m.subject===subject).map(m=>m.id));
    const {correct,total,accuracy,first}=assess(scores.filter(r=>ids.has(r.lessonId)));
    return [subject,{correct,total,accuracy,first}];
  }));
  const attempts=scores.map(({lessonId,number,createdAt,correct,planId,session})=>({lessonId,number,createdAt,correct,planId,session})).reverse();
  for(const p of plans){
    const rows=scores.filter(r=>r.planId===String(p._id));
    const stage=stages(p,progress.marks,books,records);
    p.finished=stage.complete;
    p.performance=Object.fromEntries(Object.entries(report(rows)).filter(([id])=>stage.finished.has(id)));
    p.daily=Object.fromEntries([...stage.days].map(date=>[date,report(rows.filter(r=>p.sessions[r.session]?.date===date))]));
  }
  const reports=Object.fromEntries([...banks.keys()].map(id=>[id,performanceFor(records.filter(r=>r.lessonId===id&&(!r.number||bankIds[id]?.includes(r.number))))]));
  for(const p of plans)if(p.finished)p.suggestion=followUp(p,p.performance,banks,reports);
  const rate=reports[RATE];
  for(const [id,r] of Object.entries(reports))
    if(r.answered&&progress.states[id]==="available")progress.states[id]="in_progress";
  if ((rate.answered || rate.summary || books.some(b=>b.lessonId==="1-1")) && progress.states[RATE]==="available")
    progress.states[RATE]="in_progress";
  return {...progress,subjects,attempts, performance:report(scores), legacySets:user.stream==="scientific"?legacySets:{}, reports,bank:user.stream==="scientific"?bankIds:{}, rate, books, plans, personalizedAt:assessment?.completedAt || null};
}
router.get("/",asyncHandler(async(req,res)=>{
  res.json(await studySnapshot(req.user));
}));

router.post("/plans/:id/move",asyncHandler(async(req,res)=>{
  const {date,start,session}=req.body||{};
  const where=scope(req.user);
  const plans=await FocusPlan.find(where).lean();
  const plan=plans.find(p=>String(p._id)===req.params.id);
  const target=Number.isInteger(session)&&plan?.sessions[session];
  const from=timeMinutes(start),to=from+target?.minutes;
  if(!target||!validDate(date)||date<localDate()||date===localDate()&&start<=localClock()||
     !Number.isFinite(to)||to>=1440||target.date>=localDate())throw invalid("اختر موعدًا قادمًا لجلسة متأخرة.");
  if(plans.some(p=>[...p.sessions,...p.breaks].some(s=>s.date===date&&timeMinutes(s.start)<to&&timeMinutes(s.end)>from)))
    throw invalid("الموعد يتعارض مع جلسة أو استراحة أخرى.");
  const end=String(Math.floor(to/60)).padStart(2,"0")+":"+String(to%60).padStart(2,"0");
  const updated=await FocusPlan.updateOne({...where,_id:plan._id,updatedAt:plan.updatedAt},
    {$set:{["sessions."+session]:{...target,originalDate:target.originalDate||target.date,date,start,end},
      breaks:plan.breaks.filter(b=>b.date!==target.date||b.start!==target.end)}});
  if(!updated.matchedCount)throw invalid("تغيّرت الخطة. حدّث الصفحة.");
  res.json({ok:true});
}));
router.post("/plans/:id/remove",asyncHandler(async(req,res)=>{
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw invalid("خطة غير صالحة.");
  await FocusPlan.deleteOne({...scope(req.user),_id:req.params.id});
  res.json({removed:true});
}));

router.post("/plans",asyncHandler(async(req,res)=>{
  const where = scope(req.user);
  const { eventId, form } = req.body || {};
  validateEvent(eventId);
  const filter = {...where,eventId};
  const previous = await FocusPlan.findOne(filter).lean();
  if (previous) return res.json({plan:previous});
  const [{states,marks}, assessment] = await Promise.all([evidence(req.user),LearningAssessment.findOne({owner:where.owner}).lean()]);
  const groups={};
  let result;
  try {
    const ids=[...banks.keys()].filter(id=>form?.lessonIds?.includes(id));
    if(ids.length){
      const records=await RateAttempt.find({owner:req.user._id,lessonId:{$in:ids}}).sort({createdAt:1,_id:1}).lean();
      await withPrevious(req.user._id,records);
      for(const id of ids)groups[id]=examGroup(bankIds[id],performanceFor(records.filter(r=>r.lessonId===id)).history,form.examCount);
    }
    if(form.origin){
      if(typeof form.origin!=="string"||!/^[a-f0-9]{24}$/.test(form.origin))throw invalid("الخطة الأصلية غير متاحة");
      const parent=await FocusPlan.findOne({...where,_id:form.origin}).lean();
      if(!parent)throw invalid("الخطة الأصلية غير متاحة");
      const past=await withPrevious(req.user._id,await RateAttempt.find({owner:req.user._id}).lean());
      const books=await LessonBookProgress.find({owner:req.user._id}).select("lessonId attempts finishedAt").lean();
      if(!stages(parent,marks,books,past).complete)throw invalid("أكمل أنشطة الخطة أولًا لتتمكّن من إنشاء خطة متابعة.");
      const rows=[...past,...marks.flatMap(m=>m.results),...bookResults(books)].filter(r=>r.planId===form.origin).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
      const scores=Object.fromEntries(marks.map(m=>[m.id,assess(rows.filter(r=>r.lessonId===m.id))]));
      const history=Object.fromEntries(ids.map(id=>[id,performanceFor(past.filter(r=>r.lessonId===id))]));
      const suggestion=followUp(parent,scores,banks,history);
      if(form.lessonIds.some(id=>!suggestion.lessonIds.includes(id)))throw invalid("راجع دروس المتابعة المقترحة");
      form.enrich=suggestion.enrich;
      for(const id of ids)groups[id]=suggestion.pools[id].slice(0,form.examCount??3);
    }
    result = buildFocus(form,req.user.stream,states,assessment,groups);
  }
  catch(e) { throw invalid(e.message); }
  if (result.reason) throw invalid(result.reason);
  const {parentWeeklyId,periodStart,lessonIds,goal,examDate} = result.form;
  if (parentWeeklyId) {
    const parent = await FocusPlan.findOne({...where,_id:parentWeeklyId,"form.type":"weekly"}).lean();
    const scheduled = parent?.sessions.filter(s=>s.date===periodStart).map(s=>s.lessonId) || [];
    if (!parent || parent.form.goal!==goal || parent.form.examDate!==examDate ||
        scheduled.length!==lessonIds.length || lessonIds.some(id=>!scheduled.includes(id)))
      throw invalid("راجع دروس اليوم وموعد الامتحان في الخطة الأسبوعية.");
  }
  let origin;
  if(form.origin){
    if(typeof form.origin!=="string"||!/^[a-f0-9]{24}$/.test(form.origin)||!await FocusPlan.exists({...where,_id:form.origin}))throw invalid("الخطة الأصلية غير متاحة");
    origin=form.origin;
    const others=await FocusPlan.find(where).lean();
    if(result.sessions.some(s=>others.some(p=>[...p.sessions,...p.breaks].some(t=>t.date===s.date&&t.start<s.end&&s.start<t.end))))throw invalid("الموعد يتعارض مع خطة محفوظة. اختر وقتًا آخر.");
  }
  const values = {origin,form: result.form, sessions:result.sessions, breaks:result.breaks, minutes:result.minutes,
    personalizedAt:assessment?.completedAt || null};
  try {
    const plan = await FocusPlan.findOneAndUpdate(filter,{$setOnInsert:values},{upsert:true,returnDocument:"after"});
    res.json({plan});
  } catch(e) {
    if(e.code!==11000) throw e;
    res.json({plan:await FocusPlan.findOne(filter)});
  }
}));

// Preview and confirm against the same owner, schedule version and bank.
router.post("/plans/:id/exams",asyncHandler(async(req,res)=>{
  requireRate(req.user);
  if(!/^[a-f0-9]{24}$/i.test(req.params.id))throw invalid("خطة غير صالحة");
  const where={...scope(req.user),_id:req.params.id};
  const plan=await FocusPlan.findOne(where).lean();
  const id=examLesson(req.body.lessonId);
  const publicQuestions=banks.get(id);
  const lesson=plan?.sessions.find(s=>s.lessonId===id);
  if(!lesson)throw invalid("الدرس غير موجود في الخطة.");
  const valid=publicQuestions.map(q=>q.number);
  const existing=plan.sessions.filter(s=>s.lessonId===id).flatMap(s=>s.activities.filter(a=>a.id==="exam").flatMap(a=>a.numbers));
  const missing=existing.filter(n=>!valid.includes(n));
  if(existing.length&&!missing.length)throw invalid("الأسئلة مضافة بالفعل.");
  const records=await RateAttempt.find(rateScope(req.user,id)).sort({createdAt:1,_id:1}).lean();
  const count=missing.length||req.body.count||3;
  if(!Number.isInteger(count)||count<1||count>8)throw invalid("اختر من سؤال إلى ثمانية.");
  const numbers=examGroup(valid.filter(n=>!existing.includes(n)),performanceFor(records).history,count);
  if(!numbers.length||missing.length>numbers.length)throw invalid("لا توجد أسئلة بديلة كافية.");
  const extra=missing.length?0:numbers.length*4;
  const sessions=plan.sessions,breaks=plan.breaks||[];
  let when=lesson.date;
  if(missing.length){
    for(const s of sessions)for(const a of s.activities)if(a.id==="exam")
      a.numbers=a.numbers.map(n=>missing.includes(n)?numbers[missing.indexOf(n)]:n);
  }else{
    const session={...lesson,activities:[{id:"exam",numbers,minutes:extra,addedAt:new Date(),
      title:"أسئلة وزارية · "+numbers.length+" أسئلة",guidance:"راجع الحل بعد المحاولة."}],minutes:extra};
    if(plan.form.type==="weekly"){
      const used=sessions.filter(s=>s.date===lesson.date).reduce((sum,s)=>sum+s.minutes,0);
      if(used+extra>(plan.form.budgets?.[lesson.date]??1440))throw invalid("ميزانية اليوم لا تكفي. قلّل العدد أو أنشئ خطة بوقت أطول.");
      sessions.splice(sessions.findLastIndex(s=>s.date===lesson.date)+1,0,session);
    }else{
      const last=sessions.at(-1);
      const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
      const clock=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,"0")).join(":");
      const end=minutes(last.end);
      const slot=plan.form.availability.find(v=>v.date===last.date&&Math.max(end+5,minutes(v.start))+extra<=minutes(v.end));
      if(!slot)throw invalid("لا توجد فترة بعد آخر جلسة تتّسع للأسئلة والاستراحة. قلّل العدد أو زد الوقت في خطة جديدة.");
      const start=Math.max(end+5,minutes(slot.start));
      Object.assign(session,{id:"session-"+(sessions.length+1),date:last.date,start:clock(start),end:clock(start+extra)});
      breaks.push({date:last.date,start:last.end,end:clock(end+5),minutes:5});
      when=last.date+" · "+session.start+" · بعد استراحة ٥ دقائق";
      sessions.push(session);
    }
  }
  const preview={version:plan.updatedAt,lesson:lesson.lessonTitle,numbers,missing,extra,when,
    prompts: numbers.map(n=>publicQuestions.find(q=>q.number===n).prompt)};
  if(!req.body.confirm)return res.json(preview);
  if(JSON.stringify(req.body.confirm)!==JSON.stringify(preview))throw invalid("تغيّرت المجموعة. راجع المعاينة مجددًا.");
  const saved=await FocusPlan.updateOne({...where,updatedAt:plan.updatedAt},{$set:{sessions,breaks},$inc:{minutes:extra}});
  if(!saved.matchedCount)throw invalid("تغيّرت الخطة. أعد تحميلها.");
  res.json({updated:true});
}));

router.post("/plans/:id/preferences",asyncHandler(async(req,res)=>{
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw invalid("خطة غير صالحة.");
  const where = {...scope(req.user), _id:req.params.id};
  const plan = await FocusPlan.findOne(where).lean();
  const assessment = await LearningAssessment.findOne({owner:req.user._id}).lean();
  if (!plan || !assessment?.completedAt) throw invalid("الخطة أو التفضيلات غير متاحة.");
  // Rebuild with the original study/review decisions, never with today's new completions.
  const states = Object.fromEntries(plan.sessions.filter(s=>s.review).map(s=>[s.lessonId,"completed"]));
  const nums={};
  for(const s of plan.sessions)for(const a of s.activities)if(a.numbers)(nums[s.lessonId]??=[]).push(...a.numbers);
  const updated = buildFocus(plan.form,req.user.stream,states,assessment,nums);
  const sessions = plan.sessions.map((s,i)=>{
    const next = updated.sessions[i];
    if (!next || next.lessonId!==s.lessonId || next.date!==s.date || next.minutes!==s.minutes || next.start!==s.start)
      throw invalid("تغيّرت مدة الدروس. احتفظنا بجدولك القديم.");
    const exam=s.activities.find(a=>a.id==="exam");
    if(JSON.stringify(exam?.numbers)!==JSON.stringify(next.activities.find(a=>a.id==="exam")?.numbers))
      throw invalid("لا يمكن نقل الأسئلة بين الجلسات دون تعديل الخطة.");
    return {...s,activities:next.activities.map(a=>a.id==="exam"?exam:a)};
  });
  await FocusPlan.updateOne(where,{$set:{sessions,personalizedAt:assessment.completedAt}});
  res.json({updated:true});
}));

router.get("/rate",asyncHandler(async(req,res)=>{
  requireRate(req.user);
  const id=examLesson(req.query.lessonId);
  const publicQuestions=req.query.additional==="1"&&id===RATE?[...banks.get(id),...additional]:banks.get(id);
  const attempts = await RateAttempt.find(rateScope(req.user,id)).sort({createdAt:1,_id:1}).lean();
  await withPrevious(req.user._id,attempts,id);
  const relevant=req.query.planId ? attempts.filter(r=>r.planId===req.query.planId) : attempts;
  res.json({questions:publicQuestions, ...performanceFor(relevant.filter(r=>!r.number||publicQuestions.some(q=>q.number===r.number)))});
}));
router.post("/rate",asyncHandler(async(req,res)=>{
  requireRate(req.user);
  const {number,eventId,answer} = req.body || {};
  validateEvent(eventId);
  const lessonId=examLesson(req.body.lessonId);
  if(number===0&&lessonId!==RATE)throw invalid("الملخص غير متاح.");
  const item = number===0 && req.body.finished===true ? {number:0,answer:"",correct:null} : grade(number,answer,lessonId);
  const planId=req.body.planId;
  if(planId!==undefined){
    if(typeof planId!=="string"||!/^[a-f0-9]{24}$/i.test(planId)||!number||
      !await FocusPlan.exists({...scope(req.user),_id:planId,sessions:{$elemMatch:{lessonId,activities:{$elemMatch:{id:"exam",numbers:number}}}}}))
      throw invalid("السؤال لا ينتمي لهذه الخطة.");
  }
  let session;
  if(planId){
    const plan=await FocusPlan.findOne({...scope(req.user),_id:planId}).lean();
    session=plan?.sessions.findIndex(s=>s.lessonId===lessonId&&s.activities.some(a=>a.id==="exam"&&a.numbers.includes(number)));
  }
  const reviewPlan=req.body.reviewPlan;
  if(number===0 && reviewPlan){
    if(!/^[a-f0-9]{24}$/i.test(reviewPlan))throw invalid("خطة غير صالحة");
    const result=await FocusPlan.updateOne({...scope(req.user),_id:reviewPlan,
      sessions:{$elemMatch:{lessonId:RATE,review:true,"activities.id":"summary"}}},{$set:{summaryReviewed:true}});
    if(!result.matchedCount)throw invalid("المراجعة غير متاحة في هذه الخطة");
    return res.json({summary:true});
  }
  const filter = {...rateScope(req.user,lessonId), eventId:number===0 ? "summary" : eventId};
  const {states} = await evidence(req.user);
  const review = complete(states[lessonId]);
  let attempt;
  try {
    attempt = await RateAttempt.findOneAndUpdate(filter,{$setOnInsert:{...item,review,planId,session}},{upsert:true,returnDocument:"after"});
  } catch(e) {
    if(e.code!==11000) throw e;
    attempt = await RateAttempt.findOne(filter);
  }
  if (attempt.planId!==planId || attempt.number!==number || attempt.answer!==item.answer)
    throw new ApiError(409,"DUPLICATE","المحاولة محفوظة. ابدأ محاولة جديدة.");
  res.json(number===0 ? {summary:true} : {result:explain(attempt)});
}));
export default router;
