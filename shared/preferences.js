// One schema for server validation and the settings controls. First choice is the default.
export const sections = {
  account: "حسابي|Account",
  billing: "الاشتراك والدفع|Subscription & billing",
  security: "الأمان والخصوصية|Security & password",
  appearance: "المظهر واللغة|Appearance & language",
  study: "تفضيلات الدراسة|Learning",
  voice: "مساعد نبراس الصوتي|Voice assistant",
  tutor: "المعلّم الذكي|AI tutor",
  alerts: "الإشعارات|Notifications",
  media: "الصوت والوسائط|Audio & media",
  focus: "وضع التركيز|Focus mode",
  support: "الدعم الفني|Support",
  help: "المساعدة وحول نبراس|Help & about",
};
export const fields = {
  appearance: {
    theme: ["الثيم|Theme", ["light", "dark", "system"], "فاتح،داكن،حسب الجهاز|Light,Dark,System"],
    locale: ["لغة الموقع|Language", ["ar", "en"], "العربية،English"],
    size: ["حجم الخط|Font size", ["medium", "small", "large"], "متوسط،صغير،كبير|Medium,Small,Large"],
    motion: ["تقليل الحركة|Reduce motion", false],
    contrast: ["تباين عالٍ|High contrast", false],
    numbers: ["الأرقام|Digits", ["latn", "arab"], "123،١٢٣"],
    clock: ["نظام الساعة|Clock", [24, 12]],
    week: ["بداية الأسبوع|Week starts", [6, 0, 1], "السبت،الأحد،الاثنين|Saturday,Sunday,Monday"],
  },
  study: {
    mode: [
      "طريقة الدراسة|Learning style",
      ["auto", "V", "A", "R", "K"],
      "تلقائي،بصرية،سمعية،قراءة وكتابة،تطبيق|Auto,Visual,Auditory,Reading & writing,Practice",
    ],
    start: ["وقت الدراسة|Study time", "17:00"],
    duration: ["مدة الجلسة بالدقائق|Session minutes", [40, 25, 30, 45, 50, 60]],
    rest: ["الاستراحة بالدقائق|Break minutes", [5, 10, 15]],
    days: ["أيام الدراسة والباقي راحة|Study days and rest", "days"],
    goal: ["الهدف اليومي بالدقائق|Daily minutes", [90, 60, 120, 150, 180, 240]],
    intensity: [
      "الكثافة|Intensity",
      ["balanced", "light", "intensive"],
      "متوازنة،خفيفة،مكثفة|Balanced,Light,Intensive",
    ],
    weakReview: ["اقتراح مراجعة نقاط الضعف|Suggest weak lessons", true],
    resume: ["استئناف الدراسة|Resume learning", true],
  },
  voice: {
    hidden: ["إخفاء الشخصية|Hide assistant", false],
    sound: ["الردود الصوتية|Voice replies", true],
    voice: ["الصوت|Voice", ["Puck", "Kore"], "ذكوري،أنثوي|Male,Female"],
    language: ["اللغة|Language", ["ar", "en"], "العربية،English"],
    formal: ["التحدث بالفصحى بدل الفلسطينية|Standard Arabic instead of Palestinian", false],
    volume: ["مستوى الصوت|Volume", 0.8],
    animation: ["حركة الشخصية|Animation", true],
    mouth: ["مزامنة الفم|Lip sync", true],
    pause: ["إيقاف السبورة أثناء السؤال|Pause board while asking", true],
  },
  tutor: {
    history: ["حفظ المحادثات الجديدة|Save new conversations", true],
    replyLanguage: [
      "لغة الإجابة|Reply language",
      ["auto", "ar", "en"],
      "حسب السؤال،العربية،English|Auto,Arabic,English",
    ],
    detail: ["التفصيل|Detail", ["balanced", "short", "long"], "متوازن،مختصر،مفصل|Balanced,Brief,Detailed"],
    steps: ["خطوة بخطوة|Step by step", false],
    examples: ["أمثلة محلولة|Worked examples", false],
    sources: ["عرض المصادر|Show sources", true],
    teacherSize: ["حجم المعلّم|Teacher size", [230, 150, 180, 260, 290, 320]],
    teacherVoice: ["صوت المعلّم|Teacher voice", true],
    teacherMicrophone: ["السماح بزر الميكروفون|Enable microphone button", true],
    teacherGestures: ["الإيماءات|Gestures", true],
    teacherNaturalIdle: ["حركة الانتظار|Idle motion", true],
    teacherAutoQuality: ["جودة تلقائية|Auto quality", true],
    teacherGlow: ["الإضاءة|Lighting", true],
    teacherShadow: ["الظل|Shadow", true],
    teacherQuality: [
      "جودة المعلّم|Quality",
      ["balanced", "low", "high"],
      "متوازنة،منخفضة،عالية|Balanced,Low,High",
    ],
    teacherIntensity: ["شدة الإيماءات|Gesture intensity", 0.8],
    teacherMotion: ["الحركة|Motion", [1, 0], "طبيعية،هادئة|Natural,Quiet"],
    teacherRecognition: ["التعرف الصوتي|Speech recognition", ["auto", "browser"], "الخادم،المتصفح|Server,Browser"],
  },
  alerts: {
    study: ["موعد الدراسة|Study time", true],
    lead: ["التذكير قبل الموعد بالدقائق|Lead minutes", [10, 5, 15, 30]],
    late: ["المتراكمات|Overdue", true],
    review: ["المراجعة|Reviews", true],
    tests: ["الاختبارات|Tests", true],
    award: ["الإنجازات|Achievements", true],
    weekly: ["تقرير الأسبوع|Weekly report", true],
    streak: ["سلسلة الدراسة|Streak", true],
    expiry: ["انتهاء الاشتراك|Subscription expiry", true],
    content: ["محتوى جديد|New content", true],
    reply: ["ردود الدعم|Support replies", true],
    status: ["حالة التذكرة|Ticket status", true],
    quiet: ["عدم الإزعاج|Do not disturb", false],
    from: ["من|From", "22:00"],
    to: ["إلى|Until", "07:00"],
  },
  media: {
    board: ["صوت السبورة|Board volume", 1],
    rate: ["سرعة الشرح|Playback speed", [1, 0.8, 1.25, 1.5]],
    continueBoard: ["استئناف الشرح|Resume board", true],
    captions: ["نص الشرح|Captions", true],
    achievement: ["صوت الإنجاز|Achievement sound", false],
    correct: ["صوت الإجابة الصحيحة|Correct answer", false],
    mute: ["كتم المؤثرات|Mute effects", false],
    saveData: ["توفير البيانات|Data saver", false],
  },
  focus: {
    auto: ["تفعيل مع جلسة الخطة|Start with plan session", false],
    hide: ["إخفاء الشخصية|Hide assistant", true],
    minimal: ["تقليل العناصر الثانوية|Hide distractions", true],
    still: ["تقليل الحركة|Reduce motion", true],
    silent: ["كتم المؤثرات|Mute effects", true],
    snooze: ["تعليق التنبيهات|Pause alerts", true],
  },
};
export const defaults = Object.fromEntries(
  Object.values(fields).flatMap((group) =>
    Object.entries(group).map(([key, [, v]]) => [
      key,
      Array.isArray(v) ? v[0] : v === "days" ? [6, 0, 1, 2, 3, 4] : v,
    ]),
  ),
);
export function validSetting(k, value) {
  const spec = Object.values(fields).find((g) => Object.hasOwn(g, k))?.[k]?.[1];
  if (Array.isArray(spec)) return spec.includes(value);
  if (spec === "days")
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.length <= 7 &&
      value.length === new Set(value).size &&
      value.every((x) => Number.isInteger(x) && x >= 0 && x <= 6)
    );
  if (typeof spec === "string") return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (typeof spec === "number") return Number.isFinite(value) && value >= 0 && value <= 1;
  return typeof spec === "boolean" && typeof value === "boolean";
}
export const quietNow = (p, t) => p.quiet && (p.from < p.to ? t >= p.from && t < p.to : t >= p.from || t < p.to);
export const types = {
  login: "الدخول والحساب|Account",
  billing: "الاشتراك والدفع|Billing",
  plan: "الخطة|Plan",
  board: "السبورة|Board",
  book: "الكتاب التفاعلي|Book",
  content: "خطأ بالمحتوى|Content",
  answer: "اعتراض على إجابة|Answer dispute",
  tests: "الاختبارات والنتائج|Tests",
  tutor: "المعلم الذكي|Tutor",
  voice: "المساعد الصوتي|Voice",
  technical: "مشكلة تقنية|Technical",
  idea: "اقتراح تطوير|Suggestion",
  other: "أخرى|Other",
};
export const statuses = {
  new: "بانتظار المراجعة|New",
  active: "قيد المعالجة|In progress",
  waiting: "بانتظار رد الطالب|Waiting for student",
  solved: "تم الحل|Solved",
  closed: "مغلقة|Closed",
};
export const priorities = {
  normal: "عادية|Normal",
  low: "منخفضة|Low",
  high: "مرتفعة|High",
  urgent: "عاجلة|Urgent",
};
