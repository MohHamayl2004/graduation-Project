// The Ministry exam questions of math unit one: complete, correctly keyed, and
// free of notation the page cannot draw. The keys themselves were checked
// against the Ministry's own answer key when the bank was built.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ministryLessons, ministryQuizzes } from "../src/data/quizzes/ministryUnitOne.js";
import { writtenLessons } from "../src/data/quizzes/ministryUnitOneWritten.js";
import { quizzes } from "../src/data/quizzes/rateOfChange.js";
import { parseMath } from "../src/pages/Quizzes/mathMarkup.js";
import { toMarkup } from "../scripts/question-bank/markup.mjs";
import { subjectsFor } from "../shared/learningMap.js";

const lessons = ["1-1", "1-2", "1-3", "1-4", "1-5", "1-6", "1-7"];
const strings = (nodes) => nodes.flatMap((n) => (typeof n === "string" ? [n]
  : Object.values(n).flatMap((v) => (n.cases ? v.flatMap(strings) : strings(v)))));
function drawable(text, where) {
  const left = strings(parseMath(text)).join(" ").replace(/م\/[ثد]|بالمتر\/دقيقة|\/ /g, "");
  assert.doesNotMatch(left, /[{}^_|/√∛]/, `${where}: ${text}`);
}

test("181 circle questions and 156 written ones over the seven lessons", () => {
  assert.deepEqual(ministryLessons.map((l) => [l.lesson, l.count]), [["1-1", 21], ["1-2", 38], ["1-3", 14], ["1-4", 30], ["1-5", 32], ["1-6", 32], ["1-7", 14]]);
  assert.deepEqual(writtenLessons.map((l) => [l.lesson, l.questions.length]), [["1-1", 12], ["1-2", 17], ["1-3", 6], ["1-4", 14], ["1-5", 53], ["1-6", 30], ["1-7", 24]]);
  assert.equal(new Set(quizzes.map((q) => q.id)).size, quizzes.length);
});

test("every circle question has four distinct choices, a key, an exam and a solution", () => {
  for (const quiz of ministryQuizzes) {
    assert.ok(quiz.questions.length <= 14, quiz.id);
    assert.equal(new Set(quiz.questions.map((q) => q.id)).size, quiz.questions.length);
    for (const q of quiz.questions) {
      const where = `${quiz.id} ${q.id}`;
      assert.deepEqual(q.choices.map((c) => c.key), ["أ", "ب", "ج", "د"], where);
      assert.equal(new Set(q.choices.map((c) => c.text)).size, 4, where);
      assert.ok(q.choices.some((c) => c.key === q.answer), where);
      assert.match(q.tag, /^وزاري ٢٠[٠-٩]{2}/, where);
      assert.ok(q.solution.length >= 1, where);
      for (const text of [q.stem, ...q.choices.map((c) => c.text), ...q.solution]) drawable(text, where);
    }
  }
});

test("written questions draw, and their figures exist", () => {
  for (const { lesson, questions } of writtenLessons) for (const q of questions) {
    for (const text of [q.stem, q.answer, q.note]) if (text) drawable(text, `${lesson} ${q.id}`);
    if (q.figure) { assert.ok(fs.existsSync(new URL(`../public/${q.figure}`, import.meta.url)), q.figure); assert.ok(q.figureText); }
  }
  assert.equal(writtenLessons.flatMap((l) => l.questions).filter((q) => q.figure).length, 5);
});

test("each quiz counts for a real lesson of the study map", () => {
  const ids = new Set(subjectsFor("scientific").find((s) => s.id === "math").lessons.map((l) => l.id));
  assert.deepEqual(ministryLessons.map((l) => l.lesson), lessons);
  for (const q of ministryQuizzes) assert.ok(ids.has(q.studyLessonId), q.id);
});

test("bank notation becomes stacked fractions, powers, roots and cases", () => {
  assert.equal(toMarkup("-١/(٣√٣)"), "{−١|٣√{٣}}");
  assert.equal(toMarkup("(ق/هـ)′(٣)"), "({ق|هـ})′(٣)");
  assert.equal(toMarkup("(س/أ)^ن"), "({س|أ})^{ن}");
  assert.equal(toMarkup("٦ م/ث^٢"), "٦ م/ث^{٢}");
  assert.deepEqual(parseMath("{؛{١|س}؛س^{٢}}"), [{ cases: [[{ num: ["١"], den: ["س"] }], ["س", { sup: ["٢"] }]] }]);
});
