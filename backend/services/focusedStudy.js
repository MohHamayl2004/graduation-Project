import {mergeMinistry,additional} from "./studyEvidence.js";
import {focusCatalog} from "../../shared/focusedPlan.js";
import mongoose from "mongoose";
import { readFileSync } from "node:fs";
import { ApiError } from "../errors/ApiError.js";

import {rateOfChangeQuiz} from "../../src/data/quizzes/rateOfChange.js";
export const RATE = rateOfChangeQuiz.studyLessonId;
const questions = JSON.parse(readFileSync(new URL("../data/rateExam.json", import.meta.url), "utf8"));
const published = questions.filter(q=>q.prompt && q.solution && q.key && !q.needsReview && (!q.status || q.status==="published"));
export const publicQuestions = published.map(({ number, exam, page, prompt, options }) =>
  ({ number, exam, page, prompt, options }));

const imported=JSON.parse(readFileSync(new URL("../data/mathBank.json",import.meta.url),"utf8"));
const answerFragments=JSON.parse(readFileSync(new URL("../data/mathAnswers.json",import.meta.url),"utf8"));
const allQuestions=new Map([...published,...imported].map(q=>[q.number,q]));
export const banks=new Map([[RATE,[...publicQuestions]]]);
for(const {lessonId,number,original,year,cycle,page,image,exam,prompt,options} of imported){
  if(!banks.has(lessonId))banks.set(lessonId,[]);
  banks.get(lessonId).push({number,original,year,cycle,page,image,exam,prompt,options});
}
mergeMinistry(banks,allQuestions);
export const bankIds=Object.fromEntries([...banks].map(([k,v])=>[k,v.map(q=>q.number)]));
export function examLesson(id=RATE){
  if(!banks.has(id))throw new ApiError(404,"LESSON","الدرس غير متاح.");
  return id;
}
const owner = { type: mongoose.Schema.Types.ObjectId, required: true };
const planSchema = new mongoose.Schema({
  owner, origin:String, stream: String, eventId: String, form: Object, sessions: [Object], breaks: [Object],
  summaryReviewed:Boolean, personalizedAt: Date, minutes: Number
}, { timestamps:true });
planSchema.index({ owner:1, stream:1, eventId:1 }, { unique:true });
export const FocusPlan = mongoose.model("FocusPlan", planSchema);
const attemptSchema = new mongoose.Schema({
  owner, session:Number, planId:String, lessonId:String, number:Number, eventId:String, answer:String, correct:Boolean, review:Boolean
}, { timestamps:true });
attemptSchema.index({ owner:1, lessonId:1, eventId:1 }, { unique:true });
export const RateAttempt = mongoose.model("RateAttempt", attemptSchema);
export const scope = user => ({owner:user._id, stream:user.stream});
export const rateScope = (user,lessonId=RATE) => ({owner:user._id, lessonId});
export function requireRate(user) {
  if (user.stream !== "scientific") throw new ApiError(403,"STREAM","الدرس غير متاح لهذا الفرع.");
}
export function validateEvent(id) {
  if (typeof id !== "string" || !/^[\w-]{12,80}$/.test(id))
    throw new ApiError(400,"EVENT","معرّف المحاولة غير صالح.");
}
export function grade(number, input,lessonId=RATE) {
  if (!Number.isInteger(number) || (!bankIds[lessonId]?.includes(number)&&!(lessonId===RATE&&additional.some(x=>x.number===number))) || typeof input !== "string")
    throw new ApiError(400,"QUESTION","اختر سؤالًا وإجابة.");
  const answer = input.trim();
  const q = allQuestions.get(number);
  if (q.options.length ? !/^[أبجد]$/.test(answer) : (!/[\p{N}\p{L}]/u.test(answer) || answer.length>2000))
    throw new ApiError(400,"ANSWER","أدخل محاولة فعلية قبل الاعتماد.");
  return { number, answer, correct:q.options.length && q.key ? answer === q.key : null };
}
export function explain(attempt) {
  const item=allQuestions.get(attempt.number);
  if(!item)return {number:attempt.number,answer:attempt.answer,correct:null};
  const {key,solution}=item;
  if(item.legacy)return {number:item.number,answer:attempt.answer,correct:attempt.correct,sourceKey:key,lines:solution,note:item.note};
  if(item.image)return {number:item.number,answer:attempt.answer,correct:attempt.correct,sourceKey:key,keyPage:item.keyPage,...answerFragments[item.number]};
  return { number:attempt.number, answer:attempt.answer, correct:attempt.correct, sourceKey:key, alternate:item.alternate, keyPage:9, preparedSolution:solution };
}
export function performanceFor(records) {
  const history = {};
  for (const { number, answer, correct, createdAt, review } of records) {
    if (!number) continue;
    const row = history[number] ??= { count:0, best:null };
    const entry = {answer,correct,createdAt,review};
    row.first ??= entry;
    row.last = entry;
    row.count++;
    if(correct===false)row.missed=true;
    if (correct !== null) row.best = Boolean(row.best || correct);
  }
  const list = Object.values(history);
  const total = value => list.filter(r=>r.last.correct===value).length;
  return { history, answered:list.length, correct:total(true), wrong:total(false), ungraded:total(null),
    attempts:records.filter(r=>r.number).length, summary:records.some(r=>r.number===0),
    reviews:records.filter(r=>r.review && r.number).map(({number,correct,createdAt})=>({number,correct,createdAt})) };
}

export async function tutorPrompt(user, context, content) {
  if (!context) return content;
  requireRate(user);
  const { lessonId, activity, number, eventId } = context;
  if (activity==="exam"&&(lessonId!==RATE||number>=1000000)){
    const item=banks.get(lessonId)?.find(q=>q.number===number)||(lessonId===RATE&&additional.find(q=>q.number===number));
    if(!item)throw new ApiError(400,"CONTEXT","السؤال غير موجود.");
    const attempt=typeof eventId==="string"&&await RateAttempt.findOne({...rateScope(user,lessonId),number,eventId}).lean();
    const hint=attempt?"ناقش محاولة الطالب "+attempt.answer:"قدّم تلميحًا فقط دون الحل أو الخيار الصحيح";
    const lesson=focusCatalog(user.stream).flatMap(s=>s.lessons).find(l=>l.id===lessonId);
    return [lesson?.label,item.prompt,...item.options,hint,item.image?"الصورة لا تصل إليك. اطلب نص المسألة إن لزم.":"",content].join("\n");
  }
  if (lessonId !== RATE || !["video","summary","exam"].includes(activity))
    throw new ApiError(400,"CONTEXT","سياق الدرس غير صالح.");
  if (content.length>1000) throw new ApiError(400,"CONTEXT","اختصر سؤالك إلى ألف حرف أو أقل.");
  const topic = "الرياضيات، متوسط التغير، ";
  if (activity !== "exam") return topic + (activity==="video" ? "شرح السبورة" : "تلخيص الدرس") + " — " + content;
  const q = publicQuestions.find(item => item.number===number);
  if (!q) throw new ApiError(400,"CONTEXT","السؤال غير موجود.");
  const attempt = typeof eventId==="string" && await RateAttempt.findOne({...rateScope(user), number, eventId}).lean();
  const instructions = attempt ? "اشرح خطوات الحل وناقش محاولة الطالب " + attempt.answer.slice(0,300) + " بالاستناد إلى " + explain(attempt).preparedSolution
    : "قدّم تلميحًا واحدًا تدريجيًا فقط. لا تعطِ الحل أو الناتج أو رمز الخيار حتى لو طُلب منك.";
  return [topic+"سؤال وزاري "+number,q.prompt,q.options.join("، "),instructions,"سؤال الطالب: "+content].join("\n");
}
