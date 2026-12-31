// The tutor gets the student's words first, then where the lesson stopped. The chat shows only the words.
const mark = "\n\n[مكان الطالب بالدرس] ";
const plain = (text = "") => text.replace(/\{([^{}|]+)\|([^{}]+)\}/g, "($1)/($2)").replace(/([_^])\{([^{}]+)\}/g, (_, sign, x) => sign === "^" ? `^(${x})` : x).replace(/√\{([^{}]+)\}/g, "√($1)");

export function askAbout(question, title, at) {
  if (!at) return question + mark + `درس السبورة: ${title}.`;
  const parts = [`درس السبورة: ${title}`, `القسم: ${plain(at.heading)}`, at.equation && `المكتوب على السبورة: ${plain(at.equation)}`,
    at.explanation && `آخر جملة شرحها الأستاذ: ${plain(at.explanation)}`, at.question && `السؤال المعروض: ${plain(at.question.q)}`];
  return question + mark + parts.filter(Boolean).join(". ").slice(0, 900);
}
export const questionOf = (content) => content.split(mark)[0];
