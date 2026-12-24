import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import { buildFocus, complete, examGroup } from "../../shared/focusedPlan.js";
import { pathView } from "../services/learningPath.js";
import { context } from "./pathRoutes.js";
import LessonBookProgress from "../models/LessonBookProgress.js";
import LearningAssessment from "../models/LearningAssessment.js";
import { FocusPlan, RateAttempt, scope, rateScope, requireRate, banks, bankIds, examLesson, grade, explain, validateEvent, performanceFor, RATE } from "../services/focusedStudy.js";

const router = Router();
router.use((req,res,next)=>{ res.set("Cache-Control","private, no-store"); next(); });
const invalid = message => new ApiError(400,"INVALID_PLAN",message);
async function evidence(user) {
  const ctx = await context(user);
  const lessons = pathView(ctx).subjects.flatMap(s=>s.units.flatMap(u=>u.lessons));
  const states = Object.fromEntries(lessons.map(l=>[l.id,l.state]));
  const marks = lessons.map(l=>{
    const attempts = ctx.record.nodes[l.id]?.history || [];
    const results = kind => {
      const list = attempts.filter(a=>a.kind===kind);
      return {at:list.at(-1)?.at,count:list.length,first:list[0]?.feedback.score,last:list.at(-1)?.feedback.score,
        best:list.length ? list.reduce((n,a)=>Math.max(n,a.feedback.score),0) : null,
        reviews:list.filter(a=>a.review).map(a=>a.feedback.score)};
    };
    return { id:l.id, label:l.label, unit:l.unit, subject:l.subject, state:l.state, practice:l.practice, readingReviews:l.readingReviews,
      resources:l.resources,path:l.path,readingOnly:!l.questions.length,reported:l.reported,readAt:ctx.record.nodes[l.id]?.readingReviews?.at(-1)?.at,
      hasVideo:!!l.video,videoDone:l.video?.completed,watched:l.video?.watched, score:l.score, training:results("practice"), quiz:results("quiz") };
  });
  return { states, marks };
}
router.get("/",asyncHandler(async(req,res)=>{
  const user = req.user;
  const [progress,plans,records,books,assessment] = await Promise.all([
    evidence(user),FocusPlan.find(scope(user)).sort({_id:-1}).lean(),
    user.stream==="scientific" ? RateAttempt.find({owner:user._id}).sort({createdAt:1,_id:1}).lean() : [],
    LessonBookProgress.find({owner:user._id}).select("lessonId finishedAt lastPage bookLeaf").lean(),
    LearningAssessment.findOne({owner:user._id}).select("completedAt").lean()
  ]);
  const reports=Object.fromEntries([...banks.keys()].map(id=>[id,performanceFor(records.filter(r=>r.lessonId===id))]));
  const rate=reports[RATE];
  for(const [id,r] of Object.entries(reports))
    if(r.answered&&progress.states[id]==="available")progress.states[id]="in_progress";
  if ((rate.answered || rate.summary || books.some(b=>b.lessonId==="1-1")) && progress.states[RATE]==="available")
    progress.states[RATE]="in_progress";
  for(const p of plans)p.attempted=records.filter(r=>r.planId===String(p._id)).map(r=>r.number);
  res.json({...progress, reports,bank:user.stream==="scientific"?bankIds:{}, rate, books, plans, personalizedAt:assessment?.completedAt || null});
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
  const [{states}, assessment] = await Promise.all([evidence(req.user),LearningAssessment.findOne({owner:where.owner}).lean()]);
  const groups={};
  let result;
  try {
    const ids=[...banks.keys()].filter(id=>form?.lessonIds?.includes(id));
    if(ids.length){
      const records=await RateAttempt.find({owner:req.user._id,lessonId:{$in:ids}}).sort({createdAt:1,_id:1}).lean();
      for(const id of ids)groups[id]=examGroup(bankIds[id],performanceFor(records.filter(r=>r.lessonId===id)).history,form.examCount);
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
  const values = {form: result.form, sessions:result.sessions, breaks:result.breaks, minutes:result.minutes,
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
  const publicQuestions=banks.get(id);
  const attempts = await RateAttempt.find(rateScope(req.user,id)).sort({createdAt:1,_id:1}).lean();
  const relevant=req.query.planId ? attempts.filter(r=>r.planId===req.query.planId) : attempts;
  res.json({questions:publicQuestions, ...performanceFor(relevant)});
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
    attempt = await RateAttempt.findOneAndUpdate(filter,{$setOnInsert:{...item,review,planId}},{upsert:true,returnDocument:"after"});
  } catch(e) {
    if(e.code!==11000) throw e;
    attempt = await RateAttempt.findOne(filter);
  }
  if (attempt.planId!==planId || attempt.number!==number || attempt.answer!==item.answer)
    throw new ApiError(409,"DUPLICATE","المحاولة محفوظة. ابدأ محاولة جديدة.");
  res.json(number===0 ? {summary:true} : {result:explain(attempt)});
}));
export default router;
