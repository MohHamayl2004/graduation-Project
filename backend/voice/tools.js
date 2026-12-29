import {dayAgenda} from "../../shared/dayAgenda.js";
import {localDate} from "../../shared/learningMap.js";
import {partsFor} from "../../shared/boards.js";

const pages={home:"/dashboard",courses:"/lectures",plan:"/study-plan",openProgress:"/progress",settings:"/settings",overdue:"/dashboard?view=overdue",tutor:"/ai-tutor",tests:"/quizzes",materials:"/analysis"};
const actions=[...Object.keys(pages),"back","subject","lesson","book","summary","practice","exam","board","pause","resume","repeat","previous","part","next","continue"];
const reads=["profile","catalog","today","late","results","mistakes","progress","remaining","recommendations"];
export const tools=[{functionDeclarations:[{
  name:"nipras",description:"Use for all private data and site commands. For navigation use openProgress for the progress page and overdue for the overdue list. For questions only, use progress or late without navigating. Use catalog with a subject to list lessons. Supply a precise lesson/subject name or ID. exam means ministerial questions. next and continue use plan activities. part is one-based.",
  parameters:{type:"OBJECT",properties:{action:{type:"STRING",enum:[...actions,...reads]},subject:{type:"STRING"},lesson:{type:"STRING"},part:{type:"INTEGER"}},required:["action"]}
}]}];
const clean=s=>String(s||"").toLowerCase().replace(/[أإآ]/g,"ا").replace(/[\u064b-\u065f\sـ]/g,"");
function match(rows,name){
  const exact=rows.filter(r=>r.id===name||clean(r.label)===clean(name));
  return exact.length?exact:rows.filter(r=>clean(r.label).includes(clean(name)));
}
const fail=error=>({error});
const go=url=>/^\/(lectures|quizzes|lesson|math-unit|book|dashboard|study-plan|progress|ai-tutor|analysis|settings)([/?]|$)/.test(url)&&!url.includes("..")?{command:"navigate",url}:fail("غير متاح");
const brief=r=>({lesson:r.s.lessonTitle,subject:r.s.subjectTitle,date:r.s.date,start:r.s.start,end:r.s.end,activity:r.a.title,minutes:r.a.minutes,done:r.done,locked:!!r.lock});
export async function resolveTool(args,ctx){
  if(!args||Object.keys(args).some(k=>!["action","subject","lesson","part"].includes(k)))return fail("Invalid arguments");
  const {action:a,subject,lesson,part}=args;
  if(![...reads,...actions].includes(a)||[subject,lesson].some(x=>x!==undefined&&(typeof x!=="string"||x.length>100)))return fail("Unsupported");
  if(a==="overdue"){
    const data=await ctx.snapshot();
    if(!dayAgenda(data,localDate()).late.length)return fail("ما عليك مهام متراكمة");
  }
  if(Object.hasOwn(pages,a)&&!(a==="tests"&&subject))return go(pages[a]);
  if(a==="back")return {command:a};
  if(a==="profile")return {name:ctx.user.fullName?.split(" ")[0],stream:ctx.user.stream};
  const data=await ctx.snapshot();
  const subjects=data.courses.map(s=>({id:s.id,label:s.title.split(" · ")[0]}));
  const scope=subject?match(subjects,subject):subjects;
  if(subject&&scope.length!==1)return {clarify:scope.length?scope:subjects};
  const allowed=data.marks.filter(m=>scope.some(s=>s.id===m.subjectId));
  const here=allowed.find(m=>m.id===ctx.page.lesson||m.path&&m.path===ctx.page.path);
  const list=lesson?match(allowed,lesson):allowed;
  const choices=list.map(({id,label,unit})=>({id,label,unit})).slice(0,30);
  if(a==="catalog")return subject||lesson?{lessons:choices}:{subjects};
  if(lesson&&list.length!==1)return {clarify:choices.length?choices:"حدّد اسم الدرس أو المادة"};
  const m=lesson?list[0]:here;
  if(a==="subject"||a==="tests"){
    const id=subject?scope[0].id:m?.subjectId;
    return id?go(pages[a==="tests"?"tests":"courses"]+"?subject="+encodeURIComponent(id)):{clarify:subjects};
  }
  if(a==="today"||a==="late"||a==="continue"||a==="next"){
    const date=localDate(),{all,rows,late}=dayAgenda(data,date);
    if(a==="late")return {count:late.length,items:late.slice(0,10).map(brief)};
    if(a==="today")return {date,pending:rows.filter(x=>!x.done).length,activities:rows.slice(0,20).map(brief),
      breaks:data.plans.flatMap(p=>p.breaks||[]).filter(b=>b.date===date).slice(0,10).map(({start,end,minutes})=>({start,end,minutes}))};
    const current=all.findIndex(r=>r.query===ctx.page.query);
    const next=(a==="next"&&current>=0?all.slice(current+1):[...rows,...all]).find(x=>!x.lock&&!x.done);
    if(next)return go(next.url);
    const active=allowed.find(x=>x.state==="in_progress");
    return a==="continue"&&active?go("/lectures?lesson="+encodeURIComponent(active.id)):fail("لا يوجد نشاط متاح في الخطة");
  }
  const ids=new Set(list.map(l=>l.id));
  if(a==="results")return {quizzes:list.filter(l=>l.quiz.at).sort((x,y)=>new Date(y.quiz.at)-new Date(x.quiz.at)).slice(0,6).map(l=>({lesson:l.label,score:l.quiz.last,date:l.quiz.at}))};
  if(a==="mistakes")return {recent:data.attempts.filter(t=>ids.has(t.lessonId)&&t.correct===false).slice(0,8).map(t=>({lesson:list.find(x=>x.id===t.lessonId).label,number:t.number}))};
  if(a==="recommendations")return {suggestions:data.plans.filter(p=>p.suggestion).slice(0,2).flatMap(p=>p.suggestion.lessonIds.filter(id=>ids.has(id)).map(id=>({lesson:list.find(l=>l.id===id).label,focus:p.suggestion.enrich.includes(id)?"تعزيز":"تحسين"}))).slice(0,8)};
  if(a==="progress")return {total:list.length,completed:list.filter(l=>["completed","mastered"].includes(l.state)).length,
    studied:list.filter(l=>l.state==="in_progress"||l.quiz.at).slice(0,10).map(l=>({lesson:l.label,state:l.state,accuracy:data.performance[l.id]?.accuracy,board:l.board?.parts?.map(b=>b.cursor)}))};
  if(a==="remaining"){
    const items=(m?[m]:list).filter(l=>data.bank[l.id]).map(l=>({lesson:l.label,left:data.bank[l.id].length-(data.reports[l.id]?.answered||0)}));
    return {total:items.reduce((n,i)=>n+i.left,0),items:items.slice(0,10)};
  }
  if(!m)return {clarify:"أي درس؟"};
  const base="/lectures?lesson="+encodeURIComponent(m.id);
  if(a==="lesson")return go(base);
  if(a==="book")return m.path?go(m.path):fail("لا يوجد كتاب مرتبط");
  if(a==="summary"||a==="practice"||a==="exam"){
    if(a==="summary"&&!m.resources?.summary||a==="exam"&&!data.bank[m.id]?.length||a==="practice"&&!m.quizSize)return fail("نشاط غير متاح");
    return go(base+"&activity="+a);
  }
  const parts=partsFor(m.id);
  if(!parts.length)return fail("لا يوجد شرح سبورة");
  if(a==="part"&&(!Number.isInteger(part)||!parts[part-1]))return fail("الجزء غير متاح");
  if(!ctx.page.board||m.id!==ctx.page.lesson){
    if(a==="board"||a==="part")return go(base+"&board="+encodeURIComponent(parts[(part||1)-1].code));
    return fail("افتح السبورة أولاً");
  }
  return {command:a==="board"?"resume":a,part,lesson:m.id};
}

// Keep explicit study queries useful even when Live replies with an acknowledgement only.
export function requestedReport(question){
  const q=clean(question);
  if(/متراكم|متاخر|overdue/.test(q))return "late";
  if(/تقدمي|وينوقفت|myprogress/.test(q))return "progress";
  if(/بتنصحني|لازماراجع|نقاطضعفي|recommendations/.test(q))return "recommendations";
  if(/اخطائي|غلطت|mistakes/.test(q))return "mistakes";
  if(/نتيجتي|علامتي|اخر(اختبار|علامة)|latest(quiz|score)|last(test|quiz)/.test(q))return "results";
  if(/(وزاري|ministerial)/.test(q)&&/(كم|باقي|ضايل|left|remaining)/.test(q))return "remaining";
  if(/(شو|ايش|قديش|كم|what|howmuch)/.test(q)&&/(خطتي|خطة|اليوم|ضايل|today|myplan|schedule)/.test(q))return "today";
}
export function reportText(action,result,en){
  if(result.error||result.clarify)return "";
  const line=x=>[x.date,x.start,x.lesson,x.activity,x.done?"✓":"",x.minutes+(en?" min":" د")].filter(Boolean).join(" · ");
  if(action==="today")return [en?"Today · Remaining: "+result.pending:"خطة اليوم · المتبقي "+result.pending,...result.activities.map(line),
    ...result.breaks.map(b=>(en?"Break ":"استراحة ")+(b.start||"")+" · "+b.minutes+(en?" min":" د"))].join("\n");
  if(action==="progress")return (en?"Lessons completed: ":"الدروس المكتملة ")+result.completed+" / "+result.total;
  if(action==="recommendations")return result.suggestions.map(x=>x.lesson+" · "+x.focus).join("\n");
  if(action==="late")return [(en?"Overdue: ":"المتراكمات ").concat(result.count),...result.items.map(line)].join("\n");
  if(action==="results")return result.quizzes.map(x=>x.lesson+" · "+x.score).join("\n")||(en?"No quiz results yet":"ما في نتائج اختبارات محفوظة");
  if(action==="remaining")return (en?"Questions remaining: ":"الأسئلة المتبقية ")+result.total;
  if(action==="mistakes")return result.recent.map(x=>x.lesson+" · "+x.number).join("\n")||(en?"No mistakes recorded":"ما في أخطاء مسجّلة");
  return "";
}

// Only exact, unambiguous imperatives can fall back to a command. Never infer actions from prose.
export function explicitCommand(text){
  const q=clean(text).replace(/[؟?!.،,]/g,"")
    .replace(/^(?:يانبراس|نبراس)?(?:لوسمحت|ممكن|بدي|منفضلك)?/,"")
    .replace(/(?:لوسمحت|منفضلك|please)$/,"");
  const staticCommands={
    "وقفالشرح":"pause","وقفالشرحشوي":"pause","pause":"pause","pauseexplanation":"pause",
    "كملالشرح":"resume","resume":"resume","resumeexplanation":"resume","عيدالخطوة":"repeat",
    "repeatthestep":"repeat","ارجعخطوة":"previous","gobackonestep":"previous","ارجعني":"back",
    "ابدأشرحالسبورة":"board","ابداشرحالسبورة":"board","كملمنوينوقفت":"continue"
  };
  if(Object.hasOwn(staticCommands,q))return {action:staticCommands[q]};
  const command=q.match(/^(?:(?:افتح|تفتح)(?:لي)?|(?:وديني|خذني|خدني|روح|انقلني|ارجعني|رجعني|انتقل)(?:على|الى|ع|ل)|openmy|open|goto|takemeto)(.+)$/);
  if(!command)return;
  const names={دروسي:"courses",lessons:"courses",courses:"courses",الاختبارات:"tests",اختباراتي:"tests",tests:"tests",quizzes:"tests",
    الخطةالدراسية:"plan",الخطة:"plan",خطتي:"plan",studyplan:"plan",plan:"plan",الرئيسية:"home",home:"home",
    متابعةالتقدم:"openProgress",التقدم:"openProgress",تقدمي:"openProgress",progress:"openProgress",
    المتراكمات:"overdue",المهامالمتراكمة:"overdue",المتراكم:"overdue",متراكماتي:"overdue",overdue:"overdue",
    الاعدادات:"settings",اعدادات:"settings",اعداداتالحساب:"settings",settings:"settings",ارفعمادتك:"materials",رفعالمواد:"materials",
    الدروس:"courses",المواد:"courses",الموادالتعليمية:"courses",الموادالدراسية:"courses",الصفحةالرئيسية:"home",الاختبار:"tests",المعلمالذكي:"tutor",aitutor:"tutor",الكتابالتفاعلي:"book",interactivebook:"book",
    تلخيصالدرس:"summary",summary:"summary",الاسئلةالوزارية:"exam",الاسئلةالوزاريةلهذاالدرس:"exam",النشاطالتالي:"next",السبورة:"board"};
  const target=command[1].replace(/^(?:صفحة|الصفحة|قسم|القسم|the)/,"").replace(/page$/,"").replace(/^مادة/,"");
  if(!target)return;
  const testSubject=target.match(/^اختبارات(?:مادة)?(الرياضيات|الفيزياء|الكيمياء|المطالعة|التربيةالاسلامية)$/);
  if(testSubject)return {action:"tests",subject:testSubject[1]};
  if(Object.hasOwn(names,target))return {action:names[target]};
  if(target.startsWith("درس")&&target.length>3)return {action:"lesson",lesson:target.slice(3)};
  if(/^(الرياضيات|الفيزياء|الكيمياء|المطالعة|التربيةالاسلامية)$/.test(target))return {action:"subject",subject:target};
}

// Derive destinations locally. No URL supplied by Gemini is ever forwarded.
export async function reportDestination(intent,result,ctx){
  if(!intent||!result||result.error||result.clarify||ctx.commanded||
    /بدون(?:ما)?تفتح|بدونفتح|لاتفتح|ماتفتح|بساحكيلي|فقطبالشات|don['’]?topen|donotopen|chatonly/.test(clean(ctx.question)))return;
  switch(intent.action){
    case "today":return go(pages.plan);
    case "late":return go(result.count?pages.overdue:pages.home);
    case "progress":case "recommendations":return go(pages.openProgress);
    case "profile":return go(pages.settings);
    case "catalog":{
      if(!/مواد|دروس|وحدات|subjects|courses|lessons/.test(clean(ctx.question)))return;
      if(!intent.subject)return go(pages.courses);
      return resolveTool({action:"subject",subject:intent.subject},ctx);
    }
    case "results":case "mistakes":case "remaining":{
      const data=await ctx.snapshot();
      const label=result.quizzes?.[0]?.lesson||result.recent?.[0]?.lesson;
      const subject=intent.subject?match(data.courses.map(c=>({id:c.id,label:c.title.split(" · ")[0]})),intent.subject):[];
      const candidates=data.marks.filter(m=>!subject.length||subject.some(s=>s.id===m.subjectId));
      const lessons=intent.lesson?match(candidates,intent.lesson):label?candidates.filter(m=>m.label===label):[];
      const current=candidates.find(m=>m.id===ctx.page.lesson||m.path&&m.path===ctx.page.path);
      const bankSubjects=[...new Set(candidates.filter(m=>data.bank[m.id]?.length).map(m=>m.subjectId))];
      const lesson=lessons.length===1?lessons[0]:intent.action==="remaining"?current:null;
      const id=lesson?.subjectId||subject[0]?.id||(bankSubjects.length===1?bankSubjects[0]:null);
      if(!id)return go(pages.tests);
      const tab={results:"results",mistakes:"errors",remaining:"bank"}[intent.action];
      const params=new URLSearchParams({subject:id,tab});
      if(tab==="bank"&&lesson&&data.bank[lesson.id]?.length)params.set("id",lesson.id);
      return go(pages.tests+"?"+params);
    }
  }
}
