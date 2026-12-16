import { Router } from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { ApiError } from "../errors/ApiError.js";
import { buildFocus, complete } from "../../shared/focusedPlan.js";
import { pathView } from "../services/learningPath.js";
import { context } from "./pathRoutes.js";
import LessonBookProgress from "../models/LessonBookProgress.js";
import LearningAssessment from "../models/LearningAssessment.js";
import { FocusPlan, RateAttempt, scope, rateScope, requireRate, publicQuestions, grade, explain, validateEvent, performanceFor, RATE } from "../services/focusedStudy.js";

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
      return {count:list.length,first:list[0]?.feedback.score,last:list.at(-1)?.feedback.score,
        best:list.length ? list.reduce((n,a)=>Math.max(n,a.feedback.score),0) : null,
        reviews:list.filter(a=>a.review).map(a=>a.feedback.score)};
    };
    return { id:l.id, label:l.label, unit:l.unit, subject:l.subject, state:l.state, practice:l.practice, readingReviews:l.readingReviews,
      watched:l.video?.watched, score:l.score, training:results("practice"), quiz:results("quiz") };
  });
  return { states, marks };
}
router.get("/",asyncHandler(async(req,res)=>{
  const user = req.user;
  const [progress,plans,records,books,assessment] = await Promise.all([
    evidence(user),FocusPlan.find(scope(user)).sort({_id:-1}).lean(),
    user.stream==="scientific" ? RateAttempt.find(rateScope(user)).sort({createdAt:1,_id:1}).lean() : [],
    LessonBookProgress.find({owner:user._id}).select("lessonId finishedAt lastPage bookLeaf").lean(),
    LearningAssessment.findOne({owner:user._id}).select("completedAt").lean()
  ]);
  const rate = performanceFor(records);
  if ((rate.answered || rate.summary || books.some(b=>b.lessonId==="1-1")) && progress.states[RATE]==="available")
    progress.states[RATE]="in_progress";
  res.json({...progress, rate, books, plans, personalizedAt:assessment?.completedAt || null});
}));

router.post("/plans",asyncHandler(async(req,res)=>{
  const where = scope(req.user);
  const { eventId, form } = req.body || {};
  validateEvent(eventId);
  const filter = {...where,eventId};
  const previous = await FocusPlan.findOne(filter).lean();
  if (previous) return res.json({plan:previous});
  const [{states}, assessment] = await Promise.all([evidence(req.user),LearningAssessment.findOne({owner:where.owner}).lean()]);
  let result;
  try { result = buildFocus(form,req.user.stream,states,assessment); }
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

router.post("/plans/:id/preferences",asyncHandler(async(req,res)=>{
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw invalid("خطة غير صالحة.");
  const where = {...scope(req.user), _id:req.params.id};
  const plan = await FocusPlan.findOne(where).lean();
  const assessment = await LearningAssessment.findOne({owner:req.user._id}).lean();
  if (!plan || !assessment?.completedAt) throw invalid("الخطة أو التفضيلات غير متاحة.");
  // Rebuild with the original study/review decisions, never with today's new completions.
  const states = Object.fromEntries(plan.sessions.filter(s=>s.review).map(s=>[s.lessonId,"completed"]));
  const updated = buildFocus(plan.form,req.user.stream,states,assessment);
  const sessions = plan.sessions.map((s,i)=>{
    const next = updated.sessions[i];
    if (!next || next.lessonId!==s.lessonId || next.date!==s.date || next.minutes!==s.minutes || next.start!==s.start)
      throw invalid("تغيّرت مدة الدروس. احتفظنا بجدولك القديم.");
    return {...s,activities:next.activities};
  });
  await FocusPlan.updateOne(where,{$set:{sessions,personalizedAt:assessment.completedAt}});
  res.json({updated:true});
}));

router.get("/rate",asyncHandler(async(req,res)=>{
  requireRate(req.user);
  const attempts = await RateAttempt.find(rateScope(req.user)).sort({createdAt:1,_id:1}).lean();
  res.json({questions:publicQuestions, ...performanceFor(attempts)});
}));
router.post("/rate",asyncHandler(async(req,res)=>{
  requireRate(req.user);
  const {number,eventId,answer} = req.body || {};
  validateEvent(eventId);
  const item = number===0 && req.body.finished===true ? {number:0,answer:"",correct:null} : grade(number,answer);
  const filter = {...rateScope(req.user), eventId:number===0 ? "summary" : eventId};
  const {states} = await evidence(req.user);
  const review = complete(states[RATE]);
  let attempt;
  try {
    attempt = await RateAttempt.findOneAndUpdate(filter,{$setOnInsert:{...item,review}},{upsert:true,returnDocument:"after"});
  } catch(e) {
    if(e.code!==11000) throw e;
    attempt = await RateAttempt.findOne(filter);
  }
  if (attempt.number!==number || attempt.answer!==item.answer)
    throw new ApiError(409,"DUPLICATE","المحاولة محفوظة. ابدأ محاولة جديدة.");
  res.json(number===0 ? {summary:true} : {result:explain(attempt)});
}));
export default router;
