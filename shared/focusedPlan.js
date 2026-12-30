import {boardActivities,partsFor} from "./boards.js";
import { studyLessons, studySubjects } from "./studyPlanCatalog.js";
import {validSetting} from "./preferences.js";
import { subjectsFor } from "./learningMap.js";
import { normalizeStudyPlan } from "./studyPlanRules.js";
import { lessonActivities, schedulePrepared, varkProfile, scheduleRules } from "./studySchedule.js";

// Positional IDs collide across editions. Keep the old physics index in its own namespace.
export const indexedPhysics = studySubjects.find(s => s.id === "physics").units.map(unit => {
  const id = unit.id.replace("physics-", "physics-index-");
  return { id, name: unit.title, lessons: unit.lessons.map(l => ({
    id: l.id.replace("physics-", "physics-index-"), label: l.title, difficulty: l.difficulty,
    unitId: id, unit: unit.title, subject: "الفيزياء", path: null, topics: []
  })) };
});

export function focusCatalog(stream) {
  if (stream !== "scientific") return [];
  return subjectsFor(stream).filter(s => ["math", "physics"].includes(s.id)).map(subject => {
    const units = subject.id === "physics" ? indexedPhysics : subject.units;
    return { ...subject, title: subject.title.split(" · ")[0], units, lessons: units.flatMap(u => u.lessons) };
  });
}
export const selectionRows = stream => focusCatalog(stream).flatMap(s => s.lessons.map(l => ({
  subjectId: s.id, subjectTitle: s.title, unitId: l.unitId, unitTitle: l.unit,
  lessonId: l.id, lessonTitle: l.label,
  difficulty: l.difficulty ?? studyLessons.find(old => old.subjectId === s.id && old.lessonTitle === l.label)?.difficulty ?? 3
})));

export const complete = state => ["completed","mastered"].includes(state);
export function selectionEstimate(ids, stream, states = {}, assessment = null, mode="auto") {
  const rows = selectionRows(stream);
  const result = mode!=="auto"&&validSetting("mode",mode)?{version:"manual",scores:{[mode]:1}}:assessment?.completedAt ? assessment : null;
  const profile = varkProfile(result?.scores);
  const lessons = rows.filter(r => ids.includes(r.lessonId)).map(row => {
    const review = complete(states[row.lessonId]);
    let activities = lessonActivities(row, profile);
    if (review) {
      const titles = ["استرجاع الملخص","أسئلة إضافية","تصحيح الأخطاء"];
      const minutes = [5, 6, 4];
      activities = [activities[4],activities[2],activities[3]].map((a,i) => ({
        ...a, minutes:minutes[i], title: titles[i], guidance: ["استرجع القوانين ثم قارنها بالملخص.","أجب عن أسئلة جديدة دون الرجوع للحل.","راجع محاولاتك السابقة وأعد حل ما أخطأت فيه."][i]
      }));
    }
    if(!review)activities=boardActivities(row.lessonId,activities);
    return { ...row, review, activities, minutes: activities.reduce((n,a)=>n+a.minutes,0) };
  });
  return { lessons, result, minutes: lessons.reduce((n,l)=>n+l.minutes,0) };
}
export function examGroup(bank,history,count=3){
  if(!Number.isInteger(count)||count<1||count>8)throw new Error("اختر من سؤال إلى ثمانية أسئلة.");
  const priority=n=>history[n]?.last.correct===false?0:!history[n]?1:2;
  return [...new Set(bank)].sort((a,b)=>priority(a)-priority(b)).slice(0,count);
}
export function buildFocus(input, stream, states = {}, assessment = null, groups = {}) {
  let result=allocateFocus(input,stream,states,assessment,groups);
  const id=Object.keys(groups)[0];
  if(input.examCount==null && id){
    for(let n=groups[id].length-1;result.reason&&n>0;n--){
      result=allocateFocus(input,stream,states,assessment,Object.fromEntries(Object.entries(groups).map(([key,v])=>[key,v.slice(0,n)])));
    }
  }
  return result;
}
function allocateFocus(input,stream,states,assessment,groups){
  const form = normalizeStudyPlan(input, selectionRows(stream));
  for(const key of ["duration","rest","mode"]){
    if(input[key]==null)continue;
    if(!validSetting(key,input[key]))throw new Error("تحقق من خيارات الجلسة");
    form[key]=input[key];
  }
  const {lessons,result} = selectionEstimate(form.lessonIds,stream,states,assessment,form.mode);
  if(input.origin){
    lessons.sort((a,b)=>input.lessonIds.indexOf(a.lessonId)-input.lessonIds.indexOf(b.lessonId));
    for(const l of lessons){
      l.review=true;
      const strong=input.enrich?.includes(l.lessonId);
      l.activities=l.activities.filter(a=>["practice","quiz"].includes(a.id)||(!strong&&a.id==="summary"&&l.lessonId==="math-u1-l1"));
      l.minutes=l.activities.reduce((n,a)=>n+a.minutes,0);
    }
  }
  for(const l of lessons){
    const numbers=groups[l.lessonId];
    if(!numbers?.length)continue;
    const minutes=numbers.length*4;
    l.activities.splice(l.activities.findIndex(a=>a.id==="practice")+1,0,{
      id:"exam",title:"أسئلة وزارية · "+numbers.length+" أسئلة",minutes,numbers,
      guidance:"اعتمد محاولتك قبل مراجعة الحل."
    });
    l.minutes+=minutes;
  }
  form.examCount=Object.values(groups)[0]?.length;
  const schedule = schedulePrepared(form, lessons, result);
  if (form.type === "weekly") {
    const capacities = form.studyDays.map(date => input.budgets?.[date] ?? null);
    if (capacities.some(n => n !== null && (!Number.isInteger(n) || n < 1 || n > 1440)))
      throw new Error("ميزانية اليوم من دقيقة إلى ١٤٤٠ دقيقة، أو اتركها فارغة.");
    form.budgets = Object.fromEntries(form.studyDays.map((d,i)=>[d,capacities[i]]));
    const days = form.studyDays.map((date,i)=>({date, budget: capacities[i], minutes:0}));
    // No artificial start times. Keep a lesson together for the linked daily plan.
    for (const lesson of input.origin?lessons:[...lessons].sort((a,b)=>b.minutes-a.minutes)) {
      const available = days.filter(d => d.minutes + lesson.minutes <= (d.budget ?? 1440));
      const day = available.sort((a,b)=>a.minutes-b.minutes)[0];
      if (!day) break;
      day.minutes += lesson.minutes;
      schedule.sessions.push({ ...lesson, date: day.date });
    }
    schedule.sessions.sort((a,b)=>a.date.localeCompare(b.date) || lessons.findIndex(l=>l.lessonId===a.lessonId)-lessons.findIndex(l=>l.lessonId===b.lessonId));
    schedule.days = days;
    schedule.availableMinutes = capacities.includes(null) ? null : capacities.reduce((a,b)=>a+b,0);
  } else {
    for (const session of schedule.sessions)
      session.review = lessons.find(l => l.lessonId === session.lessonId).review;
  }
  const used = schedule.sessions.reduce((n,s)=>n+s.minutes,0);
  const missing = schedule.requiredStudyMinutes - used;
  const tips = [];
  const absent=lessons.filter(l=>!l.review&&!partsFor(l.lessonId).length);
  if(absent.length)tips.push("شرح السبورة غير متاح حاليًا في "+absent.map(l=>l.lessonTitle).join("، ")+"، لذا وزّعنا باقي الأنشطة.");
  const minutes = schedule.requiredStudyMinutes;
  const available = schedule.availableMinutes;
  const days = form.studyDays.length;
  const count = lessons.length;
  const reviews = lessons.filter(l=>l.review).length;
  if (reviews) tips.push("للمراجعة (" + reviews + ") · أنهيت هذا الدرس سابقًا؛ جرّب أسئلة إضافية لتثبيت الفكرة.");
  if (count > days*3) tips.push("اخترت " + count + " دروس خلال " + days + " أيام. وزّعها على أيام أكثر إن أمكن.");
  if (minutes / days > 150) tips.push("متوسط الحمل " + Math.ceil(minutes/days) + " دقيقة في اليوم. جرّب توزيع الدروس أو إضافة فترة.");
  if (missing && form.type === "weekly" && days < 7)
    tips.push("تبقّى " + missing + " دقيقة بلا مكان. زد ميزانية يوم دراسي أو حوّل يوم راحة متاحًا إلى دراسة.");
  if (!missing) tips.push("خطتك قابلة للتنفيذ. وزّعنا " + minutes + " دقيقة على " + new Set(schedule.sessions.map(s=>s.date)).size + " من الأيام المحددة.");
  const deficit = form.type === "daily" ? Math.max(missing, minutes + Math.floor((minutes-1)/schedule.rules.maxContinuousMinutes)*schedule.rules.breakMinutes - available) : Math.max(0,minutes-(available??0));
  const reason = !missing ? "" : form.type === "weekly" && available >= minutes
    ? "لا تتسع الميزانيات لدرس كامل. زد ميزانية أحد الأيام أو قلّل الدروس."
    : "الوقت غير كافٍ. أضف " + deficit + " دقيقة لفترة مناسبة أو قلّل الدروس.";
  if(missing&&Object.keys(groups).length)tips.unshift("زد وقت الدراسة أو قلّل عدد الأسئلة الوزارية. خصّص ٤ دقائق متصلة لكل سؤال.");
  return { form, sessions:schedule.sessions, breaks:schedule.breaks, available, minutes, tips, reason, reviews, days:schedule.days };
}
