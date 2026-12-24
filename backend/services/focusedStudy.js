import mongoose from "mongoose";
import { readFileSync } from "node:fs";
import { ApiError } from "../errors/ApiError.js";

export const RATE = "math-u1-l1";
const questions = JSON.parse(readFileSync(new URL("../data/rateExam.json", import.meta.url), "utf8"));
export const publicQuestions = questions.map(({ number, exam, page, prompt, options }) =>
  ({ number, exam, page, prompt, options }));

const owner = { type: mongoose.Schema.Types.ObjectId, required: true };
const planSchema = new mongoose.Schema({
  owner, stream: String, eventId: String, form: Object, sessions: [Object], breaks: [Object],
  personalizedAt: Date, minutes: Number
}, { timestamps:true });
planSchema.index({ owner:1, stream:1, eventId:1 }, { unique:true });
export const FocusPlan = mongoose.model("FocusPlan", planSchema);
const attemptSchema = new mongoose.Schema({
  owner, lessonId:String, number:Number, eventId:String, answer:String, correct:Boolean, review:Boolean
}, { timestamps:true });
attemptSchema.index({ owner:1, lessonId:1, eventId:1 }, { unique:true });
export const RateAttempt = mongoose.model("RateAttempt", attemptSchema);
export const scope = user => ({owner:user._id, stream:user.stream});
export const rateScope = user => ({owner:user._id, lessonId:RATE});
export function requireRate(user) {
  if (user.stream !== "scientific") throw new ApiError(403,"STREAM","الدرس غير متاح لهذا الفرع.");
}
export function validateEvent(id) {
  if (typeof id !== "string" || !/^[\w-]{12,80}$/.test(id))
    throw new ApiError(400,"EVENT","معرّف المحاولة غير صالح.");
}
export function grade(number, input) {
  if (!Number.isInteger(number) || !questions[number-1] || typeof input !== "string")
    throw new ApiError(400,"QUESTION","اختر سؤالًا وإجابة.");
  const answer = input.trim();
  const q = questions[number-1];
  if (q.options.length ? !/^[أبجد]$/.test(answer) : (!/[\p{N}\p{L}]/u.test(answer) || answer.length>2000))
    throw new ApiError(400,"ANSWER","أدخل محاولة فعلية قبل الاعتماد.");
  return { number, answer, correct:q.options.length ? answer === q.key : null };
}
export function explain(attempt) {
  const { key, solution } = questions[attempt.number-1];
  return { number:attempt.number, answer:attempt.answer, correct:attempt.correct, sourceKey:key, keyPage:9, preparedSolution:solution };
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
  if (lessonId !== RATE || !["video","summary","exam"].includes(activity))
    throw new ApiError(400,"CONTEXT","سياق الدرس غير صالح.");
  if (content.length>1000) throw new ApiError(400,"CONTEXT","اختصر سؤالك إلى ألف حرف أو أقل.");
  const topic = "الرياضيات، متوسط التغير، ";
  if (activity !== "exam") return topic + (activity==="video" ? "فيديو الشرح" : "تلخيص الدرس") + " — " + content;
  const q = publicQuestions.find(item => item.number===number);
  if (!q) throw new ApiError(400,"CONTEXT","السؤال غير موجود.");
  const attempt = typeof eventId==="string" && await RateAttempt.findOne({...rateScope(user), number, eventId}).lean();
  const instructions = attempt ? "اشرح خطوات الحل وناقش محاولة الطالب " + attempt.answer.slice(0,300) + " بالاستناد إلى " + explain(attempt).preparedSolution
    : "قدّم تلميحًا واحدًا تدريجيًا فقط. لا تعطِ الحل أو الناتج أو رمز الخيار حتى لو طُلب منك.";
  return [topic+"سؤال وزاري "+number,q.prompt,q.options.join("، "),instructions,"سؤال الطالب: "+content].join("\n");
}
