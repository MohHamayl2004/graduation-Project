import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { rateOfChangePart1 as part1 } from "../src/data/boards/rateOfChangePart1.js";
import { rateOfChangePart2 as part2 } from "../src/data/boards/rateOfChangePart2.js";
import { rateOfChangePart3 as part3 } from "../src/data/boards/rateOfChangePart3.js";
import { rateOfChangePart4 as part4 } from "../src/data/boards/rateOfChangePart4.js";
import { partsFor } from "../shared/boards.js";
import { boardAt, follow } from "../src/pages/BoardLesson/whiteboardFlow.js";

const recorded = [part1, part2, part3, part4].map((part, i) => [part, JSON.parse(readFileSync(new URL(`../src/data/boards/rateOfChangePart${i + 1}.timings.json`, import.meta.url)))]);

test("the whiteboard lesson never shows an answer before its question", () => {
  const beats = part1.steps.flatMap((s) => s.beats);
  assert.equal(part1.steps.length, part1.chapters.length);
  assert.equal(beats.filter((b) => b.ask).length, 7);
  for (const s of part1.steps) {
    assert.ok(s.heading, s.id);
    assert.ok(!s.beats.at(-1).ask, `${s.id} ends on an unanswered question`);
  }
  for (const { ask } of beats.filter((b) => b.ask)) {
    assert.equal(new Set(ask.choices.map((c) => c.text)).size, ask.choices.length, ask.q);
    if (ask.reply) assert.ok(ask.answer === undefined && ask.choices.every((c) => !c.why), ask.q);
    else ask.choices.forEach((c, i) => assert.equal(Boolean(c.why), i !== ask.answer, `${ask.q} ${c.text}`));
  }
  assert.deepEqual(beats.filter((b) => b.ask && !b.ask.reply).map(({ ask }) => ask.choices[ask.answer].text), ["متوسط التغير", "٠", "٣", "−٢", "٣", "ب) ١"]);
  const places = beats.filter((b) => b.ask && !b.ask.reply).map((b) => b.ask.answer);
  assert.ok(places.every((x, i) => x !== places[i - 1]), `the right answer stays in one place: ${places}`);
  for (const b of beats) {
    assert.ok(b.say.trim() && !/[\[\]{}|_^]/.test(b.say), b.say);
    for (const w of b.write ?? []) {
      const line = w.text ?? w.more;
      assert.equal(line.split("{").length, line.split("}").length, line);
    }
  }
  const f = (x) => x * x - 8 * x + 18;
  assert.deepEqual([f(4), f(5), (f(5) - f(4)) / (5 - 4)], [2, 3, 1]);
});

test("each board keeps its lines in place until it is wiped", () => {
  let before = null, boards = 0;
  part1.steps.forEach((s, step) => s.beats.forEach((b, beat) => {
    const page = boardAt(part1, { step, beat });
    const on = (p) => p.lines.flatMap((l) => l.parts).map((p) => p.on);
    if (page.key !== before?.key) { boards++; assert.ok(!beat || b.page, `${s.id} ${beat} is wiped by surprise`); }
    else {
      assert.deepEqual(page.lines.map((l) => l.key), before.lines.map((l) => l.key));
      assert.ok(on(before).every((x, i) => !x || on(page)[i]), `${s.id} ${beat} wipes a line`);
    }
    assert.ok(page.lines.length <= 7, `${page.key} is crowded`);
    const pieces = b.write?.length ?? 0;
    assert.equal(on(page).filter(Boolean).length - on(boardAt(part1, { step, beat, wrote: 0 })).filter(Boolean).length, pieces);
    if (beat === s.beats.length - 1) assert.ok(on(page).every(Boolean));
    before = page;
  }));
  assert.equal(boards, 13);
});

test("the whiteboard voice is up to date and stops at each question", () => {
  for (const [part, timings] of recorded) assert.deepEqual(Object.keys(timings), part.steps.map((s) => s.id));
  for (const [part, timings] of recorded) {
    const length = Object.values(timings).reduce((sum, t) => sum + t.end, 0);
    const listed = partsFor("math-u1-l1").find((p) => p.code === part.code);
    assert.ok(Math.abs(listed.seconds - length) < 1, `${part.code} is ${length} s long, the plan says ${listed.seconds}`);
  }
  for (const [code, timings, { id, beats }] of recorded.flatMap(([part, timings]) => part.steps.map((s) => [part.code, timings, s]))) {
    const timing = timings[id];
    // A changed sentence has to be voiced and aligned again: scripts/boards/align.py.
    assert.equal(timing.text, createHash("sha256").update(beats.map((b) => b.say).join("\n")).digest("hex").slice(0, 16), id);
    assert.equal(timing.starts.length, beats.length, id);
    assert.ok(timing.starts.every((t, i) => t >= 0 && t < (timing.starts[i + 1] ?? timing.end)), id);
    beats.forEach((b, i) => {
      const times = timing.writes[i] ?? [];
      assert.equal(times.length, b.write?.length ?? 0, `${id} ${i}`);
      assert.ok(times.every((t, k) => t >= (times[k - 1] ?? timing.starts[i]) && t < (timing.starts[i + 1] ?? timing.end)), `${id} ${i}`);
    });
    assert.ok(existsSync(new URL(`../public/audio/board-${code}/${id}.mp3`, import.meta.url)), id);
    beats.forEach((b, i) => { if (b.ask) assert.deepEqual(follow(timing, beats, i, timing.end), { beat: i, wait: true, wrote: Infinity }); });
  }
  const beats = [{}, {}, { ask: true }, {}], timing = { starts: [0, 2, 4, 6], writes: { 1: [2.2, 3] } };
  assert.deepEqual(follow(timing, beats, 0, 2.5), { beat: 1, wait: false, wrote: 1 });
  assert.deepEqual(follow(timing, beats, 1, 3.1), { beat: 1, wait: false, wrote: 2 });
  assert.deepEqual(follow(timing, beats, 0, 60), { beat: 2, wait: true, wrote: Infinity });
});

const answers = new Map([
  [part2, ["ميل المستقيم", "الظل (ظا)", "١", "٤٥°", "٠", "−١", "د) {٣π|٤}"]],
  [part3, ["٣", "١٨", "√{٢ب + ١}", "ب^{٢} + ٤ب + ٤", "ب = ٤ بس", "أ", "جـ) ٧", "١٢أ^{٢}", "٢"]],
  [part4, ["−٥", "س^{٢}", "١ + ٢هـ", "٤", "السرعة المتوسطة", "٣٣", "أ = ٤", "جـ) ٤"]],
]);
for (const [part, expected] of answers) test(`${part.code}: its questions, cues and boards hold`, () => {
  const bare = (t) => t.replace(/[\u064b-\u0652،؛:.؟!]/g, "");
  const beats = part.steps.flatMap((s) => s.beats);
  assert.equal(part.steps.length, part.chapters.length);
  const graded = beats.filter((b) => b.ask && !b.ask.reply).map((b) => b.ask);
  assert.deepEqual(graded.map((a) => a.choices[a.answer].text), expected);
  assert.ok(graded.every((a, i) => a.answer !== graded[i - 1]?.answer));
  for (const a of graded) a.choices.forEach((c, i) => assert.equal(Boolean(c.why), i !== a.answer, `${a.q} ${c.text}`));
  part.steps.forEach((s, step) => {
    assert.ok(!s.beats.at(-1).ask, s.id);
    s.beats.forEach((b, beat) => {
      assert.ok(b.say.trim() && !/[\[\]{}|_^]/.test(b.say), b.say);
      let from = 0;
      for (const w of b.write ?? []) {
        const at = bare(b.say).indexOf(bare(w.at), from);
        assert.ok(at >= 0, `${s.id} ${beat} never says: ${w.at}`);
        from = at + 1;
        const line = w.text ?? w.more;
        assert.equal(line.split("{").length, line.split("}").length, line);
      }
      const page = boardAt(part, { step, beat });
      assert.ok(page.lines.length <= 7, `${page.key} is crowded`);
      assert.ok(!beat || b.page || page.key === boardAt(part, { step, beat: beat - 1 }).key);
    });
  });
});

test("part 2: its numbers hold", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  const f = (x) => x + Math.sin(2 * x), slope = (f(Math.PI / 2) - f(0)) / (Math.PI / 2);
  near(slope, 1); near(Math.atan(slope), Math.PI / 4);
  near(Math.atan(-Math.PI / Math.PI) + Math.PI, (3 * Math.PI) / 4);
  const sold = { 1: 2, 3: 5, 6: 3, 7: 5 }, mean = (a, b) => (sold[b] - sold[a]) / (b - a);
  near(mean(1, 3), 3 / 2); near(mean(3, 7), 0); near(mean(3, 6), -2 / 3);
});

test("parts 3 and 4: their numbers hold", () => {
  const mean = (f, a, b) => (f(b) - f(a)) / (b - a);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  near((3 - 18) / (2 - -1), -5); // Ministry 2019
  near(mean((x) => Math.sqrt(2 * x + 1), 0, 4), 1 / 2); // book, example 3
  near(mean((x) => x * x - 5, 1, 1 + 7), 9); // Ministry 2018
  near(mean((x) => 3 * x * x - 2 * x, 2, 4), 16); // Ministry 2020
  const split = (x) => (x >= 1 ? x * x : 2 * x - 1); // book, activity 3
  for (const h of [0.5, 2, 3]) near(mean(split, 1, 1 + h), 2 + h);
  for (const h of [-0.5, -3]) near(mean(split, 1, 1 + h), 2);
  const road = (t) => t * t + 8 * t; // book, example 4
  near(mean(road, 0, 3), 11); near(mean(road, 1, 4), 13);
  near(mean((t) => t * t + 4 * t + 3, 2, 5), 11); // Ministry 2021
});
