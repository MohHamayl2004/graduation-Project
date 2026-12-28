import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { rateOfChangePart1 as part1 } from "../src/data/boards/rateOfChangePart1.js";
import { boardAt, follow } from "../src/pages/BoardLesson/whiteboardFlow.js";

const part1Timings = JSON.parse(readFileSync(new URL("../src/data/boards/rateOfChangePart1.timings.json", import.meta.url)));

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
  assert.deepEqual(Object.keys(part1Timings), part1.steps.map((s) => s.id));
  for (const { id, beats } of part1.steps) {
    const timing = part1Timings[id];
    // A changed sentence has to be voiced and aligned again: scripts/boards/align.py.
    assert.equal(timing.text, createHash("sha256").update(beats.map((b) => b.say).join("\n")).digest("hex").slice(0, 16), id);
    assert.equal(timing.starts.length, beats.length, id);
    assert.ok(timing.starts.every((t, i) => t >= 0 && t < (timing.starts[i + 1] ?? timing.end)), id);
    beats.forEach((b, i) => {
      const times = timing.writes[i] ?? [];
      assert.equal(times.length, b.write?.length ?? 0, `${id} ${i}`);
      assert.ok(times.every((t, k) => t >= (times[k - 1] ?? timing.starts[i]) && t < (timing.starts[i + 1] ?? timing.end)), `${id} ${i}`);
    });
    assert.ok(existsSync(new URL(`../public/audio/board-1-1-p1/${id}.mp3`, import.meta.url)), id);
    beats.forEach((b, i) => { if (b.ask) assert.deepEqual(follow(timing, beats, i, timing.end), { beat: i, wait: true, wrote: Infinity }); });
  }
  const beats = [{}, {}, { ask: true }, {}], timing = { starts: [0, 2, 4, 6], writes: { 1: [2.2, 3] } };
  assert.deepEqual(follow(timing, beats, 0, 2.5), { beat: 1, wait: false, wrote: 1 });
  assert.deepEqual(follow(timing, beats, 1, 3.1), { beat: 1, wait: false, wrote: 2 });
  assert.deepEqual(follow(timing, beats, 0, 60), { beat: 2, wait: true, wrote: Infinity });
});
