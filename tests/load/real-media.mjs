import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = resolve(process.env.NIPRAS_MEDIA_OUTPUT || ".local/load-testing");
const runId = Date.now();
const lessonQuestion = "كيف نحسب متوسط معدل التغير بين نقطتين؟";
const videoTask = "NIPRAS lesson video generator's Hyperframes rendering stage using prepared narration";
const configurations = {
  inference: { originVariable: "NIPRAS_MODEL_ORIGIN", scope: "direct model text inference", max: 20 },
  rag: { originVariable: "NIPRAS_RAG_ORIGIN", scope: "source-bearing RAG stream from a loaded index, with separate source arrival time", max: 10 },
  video: { scope: videoTask, max: 2 },
  tts: { originVariable: "NIPRAS_REAL_TTS_ORIGIN", scope: "direct Fish speech generation", max: 10 },
  stt: { originVariable: "NIPRAS_REAL_STT_ORIGIN", scope: "direct Arabic speech recognition", max: 10 }
};
const requested = process.argv[2] || "status";
assert.ok(requested === "status" || Object.hasOwn(configurations, requested), "Use status, inference, rag, video, tts or stt");
const providerKeys = ["NIPRAS_MODEL_KEY", "NIPRAS_RAG_KEY", "NIPRAS_REAL_TTS_KEY", "NIPRAS_REAL_STT_KEY"]
  .map((name) => process.env[name]).filter(Boolean);
const safeError = (error) => providerKeys.reduce((message, key) => message.replaceAll(key, "[redacted]"), error.message);

function loopback(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/");
  assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash, "Use an explicit loopback port");
  return url;
}

const bearer = (key) => key ? { Authorization: `Bearer ${key}` } : {};
function request(base, path, options, timeoutMs = 6000) {
  const destination = new URL(path, base);
  assert.equal(destination.origin, base.origin, "Provider requests must remain on the selected loopback origin");
  assert.ok(!destination.username && !destination.password);
  return fetch(destination, { ...options, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
}

async function preflight(profile) {
  const { originVariable } = configurations[profile];
  let origin;
  if (originVariable) {
    if (!process.env[originVariable]) throw Error(`${originVariable} must point to an isolated real provider`);
    origin = loopback(process.env[originVariable]);
  }
  const model = process.env.NIPRAS_MODEL_ID;
  if (profile === "inference") {
    assert.ok(model, "Set NIPRAS_MODEL_ID to the real model under test");
    const response = await request(origin, "/v1/models", { headers: bearer(process.env.NIPRAS_MODEL_KEY) });
    assert.ok(response.ok, `Model inventory returned HTTP ${response.status}`);
    const inventory = await response.json();
    assert.ok(inventory.data?.some((entry) => entry.id === model), "Configured model is absent from provider inventory");
    return { model };
  }
  if (profile === "rag") {
    const headers = { "X-Nipras-Service-Key": process.env.NIPRAS_RAG_KEY || "" };
    const response = await request(origin, "/v1/health", { headers });
    assert.ok(response.ok, `RAG health returned HTTP ${response.status}`);
    const health = await response.json();
    assert.ok(health.contract === "v1" && health.index_loaded === true && health.vectors > 0 &&
      health.chunks > 0 && health.generation_reachable === true, "RAG index or live generation provider is unavailable");
    return { origin, headers, model: health.model, vectors: health.vectors, chunks: health.chunks };
  }
  if (profile === "video") {
    const generator = resolve(root, "scripts/generate-lesson-video.mjs");
    const cli = resolve(root, ".local/hyperframes/node_modules/hyperframes/bin/hyperframes.mjs");
    const project = resolve(process.env.NIPRAS_VIDEO_PROJECT || join(root, ".local/unit1-video"));
    await access(generator).catch(() => { throw Error("NIPRAS lesson video generator is missing"); });
    await access(cli).catch(() => { throw Error("The Hyperframes dependency of the NIPRAS lesson video generator is missing"); });
    await Promise.all(["index.html", "timings.json", "assets/gsap.min.js"].map((name) => access(join(project, name))))
      .catch(() => { throw Error("The local lesson project and prepared assets are missing"); });
    return { project, cli };
  }
  if (profile === "tts") {
    const headers = bearer(process.env.NIPRAS_REAL_TTS_KEY);
    const health = await request(origin, process.env.NIPRAS_REAL_TTS_HEALTH_PATH || "/health", { headers });
    assert.ok(health.ok, `Real TTS health returned HTTP ${health.status}`);
    await health.body?.cancel();
    return { origin, headers };
  }
  const headers = bearer(process.env.NIPRAS_REAL_STT_KEY);
  const audioPath = process.env.NIPRAS_STT_AUDIO_FILE;
  const reference = process.env.NIPRAS_STT_REFERENCE;
  assert.ok(audioPath && reference?.trim(), "Set a synthetic Arabic WAV clip and its reference transcript");
  const { size } = await stat(audioPath);
  assert.ok(size > 44 && size <= 6 * 1024 * 1024, "Use a synthetic WAV clip of at most 6 MiB");
  const clip = await readFile(audioPath);
  assert.ok(clip.subarray(0, 4).toString() === "RIFF" && clip.subarray(8, 12).toString() === "WAVE", "Input is not a WAV clip");
  const health = await request(origin, process.env.NIPRAS_REAL_STT_HEALTH_PATH || "/health", { headers });
  assert.ok(health.ok, `Real STT health returned HTTP ${health.status}`);
  await health.body?.cancel();
  return { origin, headers, clip, reference };
}

async function* ndjson(body) {
  let pending = "";
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    assert.ok(pending.length < 256_000, "RAG stream event exceeded the reader limit");
    const lines = pending.split("\n");
    pending = lines.pop();
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
  }
  if (pending.trim()) yield JSON.parse(pending);
}

async function ragSample({ origin, headers, model }) {
  const started = performance.now();
  const response = await request(origin, "/v1/tutor/stream", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ question: lessonQuestion, history: [] })
  }, 120_000);
  assert.ok(response.ok && response.headers.get("content-type")?.includes("application/x-ndjson"), `RAG stream returned HTTP ${response.status}`);
  let sourceArrivalMs;
  let firstTextMs;
  let sourceCount;
  let complete = false;
  for await (const event of ndjson(response.body)) {
    if (event.type === "meta" && model) assert.equal(event.model, model);
    if (event.type === "sources" && event.items?.length) {
      sourceArrivalMs = Math.round(performance.now() - started);
      sourceCount = event.items.length;
    }
    if (event.type === "delta" && event.text) firstTextMs ??= Math.round(performance.now() - started);
    if (event.type === "done") complete = event.found === true && event.refused !== true;
    if (event.type === "error") throw Error("RAG returned a stream error");
  }
  assert.ok(complete && sourceCount && firstTextMs !== undefined, "Expected a complete grounded reply with sources");
  return { sourceArrivalMs, firstTextMs, sourceCount };
}

async function speechSample(profile, target) {
  const body = new FormData();
  if (profile === "tts") {
    body.set("text", lessonQuestion);
    body.set("params", JSON.stringify({ max_new_tokens: 1024, temperature: 0.7, top_p: 0.8 }));
    const response = await request(target.origin, "/generate", { method: "POST", headers: target.headers, body }, 120_000);
    assert.ok(response.ok && response.headers.get("content-type")?.startsWith("audio/"), `TTS returned HTTP ${response.status}`);
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      assert.ok(bytes <= 15 * 1024 * 1024, "TTS produced more than 15 MiB");
    }
    assert.ok(bytes > 0, "TTS returned no audio");
    return { bytes };
  }
  body.set("file", new Blob([target.clip], { type: "audio/wav" }), "synthetic.wav");
  body.set("language", "Arabic");
  body.set("model", "qwen3-asr-0.6b");
  const response = await request(target.origin, "/v1/audio/transcriptions", { method: "POST", headers: target.headers, body }, 60_000);
  assert.ok(response.ok, `STT returned HTTP ${response.status}`);
  const { text } = await response.json();
  assert.ok(typeof text === "string" && text.trim().length, "STT returned no transcript");
  const normalize = (value) => value.normalize("NFKC").replace(/[\p{P}\p{M}]/gu, "").trim().replace(/\s+/gu, " ");
  return { characters: text.trim().length, matchedReference: normalize(text) === normalize(target.reference) };
}

async function videoSample(target, label) {
  const artifact = join(output, `video-${runId}-${label}.mp4`);
  const scratch = await mkdtemp(join(output, "video-render-"));
  assert.equal(resolve(scratch, ".."), output);
  try {
    await cp(target.project, scratch, { recursive: true, dereference: true });
    const started = performance.now();
    // Mirror generate-lesson-video.mjs --render without importing the app's dotenv config.
    await exec(process.execPath, [target.cli, "render", "--fps", "30", "--quality", "delivery", "--workers", "2", "-o", artifact], {
      cwd: scratch, timeout: 360_000, windowsHide: true
    });
    const renderMs = Math.round(performance.now() - started);
    const { stdout } = await exec(process.env.FFPROBE_PATH || "ffprobe", [
      "-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", artifact
    ], { timeout: 10_000, windowsHide: true });
    const media = JSON.parse(stdout);
    const durationSeconds = Number(media.format.duration);
    assert.ok(durationSeconds > 0 && ["audio", "video"].every((kind) => media.streams.some((entry) => entry.codec_type === kind)),
      "Rendered file did not contain playable audio and video streams");
    return { renderMs, durationSeconds, bytes: (await stat(artifact)).size, artifact };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function percentile(values, fraction) {
  const sorted = values.toSorted((left, right) => left - right);
  return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
}

async function run(profile, target) {
  if (profile === "inference") {
    await exec(process.execPath, [fileURLToPath(new URL("./local-model.mjs", import.meta.url))], {
      timeout: 300_000, windowsHide: true
    });
    return { resultLocation: ".local/load-testing/real-model-*.json" };
  }
  const stages = (process.env.NIPRAS_REAL_MEDIA_STAGES || "1").split(",").map(Number);
  assert.ok(stages.length <= 5 && stages.every((value, index) =>
    Number.isInteger(value) && value > (stages[index - 1] ?? 0) && value <= configurations[profile].max));
  const outputStages = [];
  for (const concurrency of stages) {
    const started = performance.now();
    const samples = await Promise.all(Array.from({ length: concurrency }, async (_, index) => {
      const sampleStart = performance.now();
      try {
        const detail = profile === "rag" ? await ragSample(target)
          : profile === "video" ? await videoSample(target, `${concurrency}-${index + 1}`)
          : await speechSample(profile, target);
        return { ...detail, durationMs: Math.round(performance.now() - sampleStart) };
      } catch (error) {
        return { error: safeError(error), durationMs: Math.round(performance.now() - sampleStart) };
      }
    }));
    const elapsed = performance.now() - started;
    const succeeded = samples.filter(({ error }) => !error).map(({ durationMs }) => durationMs);
    outputStages.push({ concurrency, successes: succeeded.length, failures: concurrency - succeeded.length,
      successesPerSecond: succeeded.length / (elapsed / 1000), p50Ms: percentile(succeeded, 0.5),
      p95Ms: percentile(succeeded, 0.95), p99Ms: percentile(succeeded, 0.99), samples });
    if (succeeded.length !== concurrency) break;
  }
  return { stages: outputStages };
}

await mkdir(output, { recursive: true });
const report = { startedAt: new Date(runId).toISOString(), snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, profiles: {} };
for (const profile of requested === "status" ? Object.keys(configurations) : [requested]) {
  const result = { scope: configurations[profile].scope };
  report.profiles[profile] = result;
  let target;
  try {
    target = await preflight(profile);
  } catch (error) {
    result.status = "blocked";
    result.reason = safeError(error);
    if (requested !== "status") process.exitCode = 2;
    continue;
  }
  if (requested === "status") {
    result.status = "ready-not-run";
    continue;
  }
  try {
    Object.assign(result, await run(profile, target));
    result.status = result.stages?.some(({ failures }) => failures > 0) ? "failed" : "measured";
  } catch (error) {
    result.status = "failed";
    result.reason = safeError(error);
  }
  if (result.status === "failed") process.exitCode = 1;
}
const path = join(output, `real-media-${runId}.json`);
await writeFile(path, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ path, statuses: Object.fromEntries(Object.entries(report.profiles).map(([name, result]) => [name, result.status])) }));
