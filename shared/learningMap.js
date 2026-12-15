import { additionalBooks, officialByStream, termForUnit } from "./studyMapBooks.js";

export const curriculumVersion = "moe-class12-2025";
// Ministry class12 edition 2025. See docs/learning-map.md. Never infer a
// lesson from legacy positional IDs when the two editions disagree.
const books = {
  ...additionalBooks,
  math: [
    "الرياضيات",
    [
      [
        "حساب التفاضل",
        "متوسط التغير|قواعد الاشتقاق|اشتقاق الدوال المثلثية|لوبيتال والأسس واللوغاريتمات|تطبيقات هندسية وفيزيائية|السلسلة|الاشتقاق الضمني",
      ],
      ["تطبيقات التفاضل", "التزايد والتناقص|القيم القصوى|التقعر والانعطاف|مسائل القيم القصوى"],
      ["المصفوفات والمحددات", "المصفوفة|عمليات المصفوفات|المحددات|المعكوس الضربي|أنظمة المعادلات"],
      ["التكامل غير المحدود", "مقدمة|قواعد التكامل|تطبيقات|طرق التكامل"],
      ["التكامل المحدود", "مجموع ريمان|التكامل المحدود|النظرية الأساسية|خصائص التكامل|المساحات والحجوم"],
    ],
  ],
  artsMath: [
    "الرياضيات",
    [
      [
        "التفاضل والتكامل",
        "متوسط التغير|المشتقة الأولى|قواعد الاشتقاق|القيم القصوى|تكامل غير محدود|تكامل محدود|تمارين",
      ],
      ["المصفوفات", "المصفوفة|العمليات|الضرب|المعكوس الضربي|قاعدة كريمر|تمارين"],
      ["المعادلات والمتسلسلات", "المعادلات الأسية|معادلات اللوغاريتمات|المتسلسلات|المتسلسلة الحسابية|تمارين"],
      ["الإحصاء", "العلامة المعيارية|التوزيع الطبيعي|تمارين"],
    ],
  ],
  physics: [
    "الفيزياء · حسب الفصول",
    [
      ["الميكانيكا", "الدفع والزخم الخطي|التصادمات|الحركة الدورانية"],
      ["الكهرباء المتحركة", "التيار والمقاومة|دارات التيار المستمر"],
      ["الكهرومغناطيسية", "المجال المغناطيسي|القوة المغناطيسية"],
    ],
  ],
  chemistry: [
    "الكيمياء",
    [
      [
        "البناء الإلكتروني",
        "الضوء|الأطياف الذرية|نموذج بور|ميكانيكا الكم|التركيب الإلكتروني|إلكترونات التكافؤ",
      ],
      ["الدورية والروابط", "الجدول الدوري|دورية الخصائص|العناصر الانتقالية|رابطة التكافؤ"],
      ["الحموض والقواعد", "الخصائص|تطور المفهوم|تأين الماء|الاتزان|خصائص الأملاح|المحاليل المنظمة|المعايرة"],
      ["الحرارة والحركية", "الديناميكا الحرارية|سرعة التفاعل وآليته"],
    ],
  ],
  arabic: [
    "المطالعة · أول ست وحدات",
    [
      ["اشتدي أزمة تنفرجي", "المطالعة|الممنوع من الصرف ١|الوافر"],
      ["غروب الأندلس", "المطالعة|رسالة إلى صديق قديم|الممنوع من الصرف ٢|التعبير"],
      ["كم حياة ستعيش", "المطالعة|الإعلال|الطويل"],
      ["القدس بوصلة ومجد", "المطالعة|الإبدال|التعبير"],
      ["التواصل الافتراضي", "المطالعة|اسم الفعل|البسيط"],
      ["أنا وليلى", "النص|معاني الواو والفاء"],
    ],
  ],
  islamic: [
    "التربية الإسلامية",
    [
      [
        "القرآن الكريم",
        "التعامل مع الوحي|خلق آدم|التربية القرآنية|التحاكم|الاعتصام|موسى والخضر|سنن المجتمعات|إبراهيم ١–١٢|إبراهيم ١٣–٣٤|إبراهيم ٣٥–٥٢",
      ],
      ["العقيدة", "حقائق الإيمان|الإيمان والمجتمع|الشرك"],
      ["الحديث", "حفظ السنة|التفقه|دوام الثواب|البدع"],
      ["السير والتراجم", "السيرة النبوية|أم المؤمنين|صلاح الدين|أعلام المسلمين"],
      ["الفقه", "الأيمان والنذور|الربا|المرابحة والتأمين|تنظيم النسل"],
    ],
  ],
};
const streams = {
  scientific: ["math", "physics", "chemistry", "arabic", "islamic"],
  literary: ["artsMath", "arabic", "islamic"],
  commercial: ["arabic", "islamic"],
  industrial: ["islamic"],
  sharia: ["arabic"],
};
export function subjectsFor(stream) {
  const official = Object.hasOwn(officialByStream, stream) ? officialByStream[stream] : [];
  const ids = new Set(Object.hasOwn(streams, stream) ? streams[stream] : []);
  for (const id of Object.keys(additionalBooks)) if (official?.includes(id)) ids.add(id);
  return Array.from(ids, (id) => {
    const [title, chapters] = books[id];
    const units = chapters.map(([name, items], i) => {
      const unitId = id + "-u" + (i + 1);
      return {
        id: unitId,
        name,
        term: termForUnit(id, i),
        lessons: items.split("|").map((label, j) => ({
          id: unitId + "-l" + (j + 1),
          label,
          subject: title,
          unit: name,
          unitId,
          path: id === "math" && i === 0
            ? (j < 3 ? "/lesson/1-" : "/math-unit/1-") + (j + 1)
            : null,
        })),
      };
    });
    const lessons = units.flatMap((u) => u.lessons);
    return { id, title, units, lessons, curriculumVersion, contentCount: lessons.filter(l => l.path).length };
  });
}
export function coverageFor(stream, subjects = subjectsFor(stream)) {
  return {
    stream,
    officialIds: Object.hasOwn(officialByStream, stream) ? officialByStream[stream] : null,
    planningIds: subjects.map(s => s.id),
    contentIds: subjects.filter(s => s.contentCount).map(s => s.id),
    curriculumVersion,
  };
}
export const days = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const localDate = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Hebron" }).format(now);
export const localClock = (now = new Date()) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Hebron", hour: "2-digit", minute: "2-digit" }).format(
    now,
  );
const stamp = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
export function validBudget(budgets, hour) {
  if (typeof hour !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hour) || !Array.isArray(budgets) || budgets.length !== 7) return false;
  const time = Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3));
  return budgets.every(n => Number.isInteger(n) && n >= 0 && n <= 360 && time + n < 1440) &&
    budgets.some(n => n >= 30);
}
export function week(subjects, starts, budgets, hour, done = [], date = localDate(), clock = localClock()) {
  const queues = subjects.map((s) => {
    const index = s.lessons.findIndex((l) => l.id === starts?.[s.id]);
    return index < 0 ? [] : s.lessons.slice(index).filter((l) => !done.includes(l.id));
  });
  return scheduleWeek(queues, budgets, hour, date, clock);
}

// Each subject contributes one queue to a single time budget. A short review
// never consumes another subject's turn unless the remaining slot is too small.
export function scheduleWeek(tasks, budgets, hour, date = localDate(), clock = localClock(), examDate = null) {
  if (!validBudget(budgets, hour)) return [];
  const time = Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3));
  const queues = tasks.filter(q => q.length).map(q => [...q]);
  const sessions = [];
  const day = new Date(date);
  if (hour < clock) day.setUTCDate(day.getUTCDate() + 1);
  let cursor = 0;
  for (let i = 0; i < 7; i++, day.setUTCDate(day.getUTCDate() + 1)) {
    const weekday = day.getUTCDay();
    const iso = day.toISOString().slice(0, 10);
    if (examDate && iso > examDate) break;
    for (let offset = 0; offset + 15 <= budgets[weekday];) {
      if (!queues.some((q) => q.length)) return sessions;
      const duration = task => task.kind === "revision" ? 15 : 30;
      let slot = cursor;
      while (slot < cursor + queues.length) {
        const task = queues[slot % queues.length][0];
        if (task && duration(task) + offset <= budgets[weekday]) break;
        slot++;
      }
      if (slot === cursor + queues.length) break;
      const lesson = queues[slot % queues.length].shift();
      if (slot === cursor || !queues[cursor % queues.length].length) cursor = slot + 1;
      sessions.push({
        ...lesson,
        day: days[weekday],
        date: iso,
        start: stamp(time + offset),
        end: stamp(time + offset + duration(lesson)),
      });
      offset += duration(lesson);
    }
  }
  return sessions;
}
export function nextSession(plan, done, now = new Date()) {
  const today = localDate(now),
    clock = localClock(now);
  return plan?.sessions.find(
    (s) => (s.kind === "revision" || !done.includes(s.id)) && (s.date > today || (s.date === today && s.end > clock)),
  );
}
