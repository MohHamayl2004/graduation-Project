// Past Ministry exam questions on math unit one, lessons 1-1 to 1-7. The
// questions are generated (see scripts/question-bank); the written ones live in
// ministryUnitOneWritten.js, which the page loads only when a lesson is opened.
import { ministrySets } from "./ministryUnitOneSets.js";

export const ministrySource = "الأسئلة من «تصنيف نماذج امتحانات الثانوية العامة»، وزارة التربية والتعليم. خطوات الحل من إعداد نبراس.";

export const ministryQuizzes = ministrySets.map((set) => ({
  ...set,
  topic: set.title.split(" — ")[0],
  kind: "ضع دائرة حول رمز الإجابة الصحيحة",
  subject: "الرياضيات",
  unit: `الوحدة الأولى: التفاضل · الدرس ${set.lesson}`,
  source: ministrySource,
}));

// [{ lesson, title, sets, count }] in textbook order.
export const ministryLessons = [...new Set(ministryQuizzes.map((q) => q.lesson))].map((lesson) => {
  const sets = ministryQuizzes.filter((q) => q.lesson === lesson);
  return { lesson, title: sets[0].topic, sets, count: sets.reduce((n, q) => n + q.questions.length, 0) };
});
// «٩ أسئلة» but «٣٨ سؤالًا».
export const questionCount = (n) => `${new Intl.NumberFormat("ar-EG").format(n)} ${n % 100 >= 3 && n % 100 <= 10 ? "أسئلة" : "سؤالًا"}`;
export const ministryUrl = (lesson) => `/quizzes?lesson=${lesson}`;
