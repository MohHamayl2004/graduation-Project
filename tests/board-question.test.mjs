import test from "node:test";
import assert from "node:assert/strict";
import { askAbout, questionOf } from "../src/pages/BoardLesson/boardQuestion.js";

test("the tutor hears where the lesson stopped, the student sees only the question", () => {
  const sent = askAbout("ليش قسمنا؟", "متوسط التغير", { heading: "التعريف", equation: "م = {Δص|Δس}", explanation: "نقسم التغيرين", question: null });
  assert.equal(questionOf(sent), "ليش قسمنا؟");
  assert.match(sent, /القسم: التعريف/);
  assert.match(sent, /\(Δص\)\/\(Δس\)/);
  assert.equal(questionOf("سؤال عادي"), "سؤال عادي");
  assert.ok(askAbout("س".repeat(600), "درس", { heading: "ق", explanation: "ك".repeat(3000) }).length < 1600);
});
