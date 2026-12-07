import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { VideoDirector, CLIPS, TALK_CLIPS } from "../src/character-engine/videoDirector.js";

// Plays the director against fake clips of fixed length; returns what played.
function simulate(director, seconds, { voice = () => false, at = {} } = {}) {
  const lengths = { idle: 6.5, talk1: 6.5, talk2: 6.5, talk3: 5.1, point: 5.1, nod: 5.1 };
  let started = 0; const played = [{ clip: director.clip, t: 0 }];
  for (let t = 0; t <= seconds; t += 1 / 30) {
    at[t.toFixed(2)]?.(director);
    director.setSpeech(voice(t), t);
    const remaining = lengths[director.clip] - (t - started);
    const change = director.update(t, { remaining, ended: remaining <= 0 });
    if (change) { started = t; played.push({ clip: change.clip, t, fade: change.fade }); }
  }
  return played;
}

test("every clip has its video", () => {
  const files = readdirSync(new URL("../src/assets/teacher-video/", import.meta.url));
  for (const clip of CLIPS) assert.ok(files.includes(`${clip}.mp4`), clip);
  assert.ok(files.includes("poster.webp"));
});

test("silent teacher loops the idle clip", () => {
  const played = simulate(new VideoDirector(), 30);
  assert.ok(played.every((p) => p.clip === "idle"));
  assert.ok(played.length >= 4, "restarts the loop");
});

test("when the voice starts she starts explaining at once, with varied clips", () => {
  const played = simulate(new VideoDirector({ random: () => 0.4 }), 30, { voice: (t) => t >= 2 && t < 25 });
  const start = played.find((p) => p.t >= 2);
  assert.ok(TALK_CLIPS.includes(start.clip) && start.t < 2.1, "starts within a frame or two");
  const talking = played.filter((p) => p.t >= 2 && p.t < 25).map((p) => p.clip);
  assert.ok(talking.every((c) => TALK_CLIPS.includes(c)), talking.join());
  for (let i = 1; i < talking.length; i++) assert.notEqual(talking[i], talking[i - 1], "never the same clip twice in a row");
});

test("when the answer ends she nods and smiles, then rests", () => {
  const played = simulate(new VideoDirector({ random: () => 0.4 }), 20, { voice: (t) => t >= 1 && t < 4 });
  const after = played.filter((p) => p.t >= 4).map((p) => p.clip);
  assert.equal(after[0], "nod");
  assert.equal(after.at(-1), "idle");
});

test("pointing interrupts at once; a short pause in speech does not stop the talking", () => {
  const point = simulate(new VideoDirector(), 8, { at: { "2.00": (d) => d.request("point") } });
  const p = point.find((x) => x.clip === "point");
  assert.ok(p && p.t < 2.1);
  // 0.3 s of silence inside an answer: still talking.
  const pause = simulate(new VideoDirector({ random: () => 0.4 }), 6, { voice: (t) => t >= 1 && !(t > 3 && t < 3.3) });
  assert.ok(!pause.some((x) => x.clip === "nod"), "no nod for a breath between sentences");
});
