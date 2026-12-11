import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { cpus, freemem, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as pause } from "node:timers/promises";

const output = resolve(".local/load-testing/ollama");
const models = resolve(".local/refactor-ollama/models");
const model = "qwen3.5:0.8b";
const concurrency = (process.env.QWEN_LOAD_STAGES || "1,2,5,10,20").split(",").map(Number);
assert(concurrency.length <= 5 && concurrency[0] === 1 && concurrency.every((n, index) => Number.isInteger(n) && n <= 20 && (!index || n > concurrency[index - 1])), "Choose increasing stages starting at 1 with at most 20 requests");
assert(freemem() > 2 * 1024 ** 3, "Insufficient free memory to test locally");
await mkdir(output, { recursive: true });

const listener = createServer().listen(0, "127.0.0.1");
await once(listener, "listening");
const { port } = listener.address();
await new Promise((done) => listener.close(done));
const origin = "http://127.0.0.1:" + port;
const server = spawn("ollama", ["serve"], {
  env: {
    ...process.env,
    OLLAMA_HOST: "127.0.0.1:" + port,
    OLLAMA_MODELS: models,
    OLLAMA_NO_CLOUD: "1",
    OLLAMA_NOPRUNE: "1",
    OLLAMA_CONTEXT_LENGTH: "2048",
    OLLAMA_NUM_PARALLEL: "2",
    OLLAMA_MAX_QUEUE: "20",
    OLLAMA_MAX_LOADED_MODELS: "1"
  },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"]
});
let logs = "";
let launchError;
server.once("error", (error) => { launchError = error; });
const stopped = once(server, "close").catch(() => {});
for (const stream of [server.stdout, server.stderr]) {
  stream.on("data", (chunk) => { logs = (logs + chunk.toString()).slice(-200000); });
}

function hostTicks() {
  return cpus().flatMap(({ times }) => [times.idle, times.user, times.sys, times.nice, times.irq])
    .reduce((result, ticks, index) => {
      result.total += ticks;
      if (index % 5 === 0) result.idle += ticks;
      return result;
    }, { total: 0, idle: 0 });
}

function percentile(samples, key, quantile) {
  const values = samples.map((sample) => sample[key]).sort((left, right) => left - right);
  return values.length ? Math.round(values[Math.ceil(values.length * quantile) - 1] * 100) / 100 : null;
}

async function generate(signal, { cancelOnToken = false } = {}) {
  const started = performance.now();
  const response = await fetch(origin + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "اشرح مفهوم متوسط معدل التغير في جملتين بالعربية." }],
      stream: true, think: false,
      options: { num_predict: 72, temperature: 0, num_ctx: 2048 }
    }),
    signal
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error("Ollama HTTP " + response.status);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let partial = "";
  let first;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      partial += value;
      const lines = partial.split("\n");
      partial = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw Error("Ollama stream failed");
        if (first === undefined && event.message?.content) {
          first = performance.now() - started;
          if (cancelOnToken) return { cancelled: true, ttftMs: first };
        }
        if (event.done) {
          assert(first !== undefined && event.eval_count > 0 && event.eval_duration > 0, "Missing generated tokens");
          return {
            ttftMs: first, totalMs: performance.now() - started,
            tokens: event.eval_count, tokensPerSecond: event.eval_count * 1e9 / event.eval_duration,
            loadMs: event.load_duration / 1e6, promptMs: event.prompt_eval_duration / 1e6
          };
        }
      }
    }
    throw Error("Incomplete Ollama stream");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const results = [];
try {
  let inventory;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (launchError || server.exitCode !== null) throw launchError || Error("Local Ollama exited");
    try {
      inventory = await (await fetch(origin + "/api/tags", { signal: AbortSignal.timeout(500) })).json();
      break;
    } catch {
      await pause(200);
    }
  }
  assert(inventory?.models?.some(({ name }) => name === model), "Cache the public test model before running. The runner never pulls models.");
  const cold = await generate(AbortSignal.timeout(20000));
  await writeFile(join(output, "cold.json"), JSON.stringify(cold, null, 2));

  for (const users of concurrency) {
    const started = performance.now();
    const before = hostTicks();
    let highestUsed = totalmem() - freemem();
    const abort = new AbortController();
    const watchdog = setInterval(() => {
      highestUsed = Math.max(highestUsed, totalmem() - freemem());
      if (freemem() < 1.5 * 1024 ** 3) abort.abort(Error("Host free memory fell below 1.5 GiB"));
    }, 250);
    let settled;
    try {
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]);
      settled = await Promise.allSettled(Array.from({ length: users }, () => generate(signal)));
    } finally {
      clearInterval(watchdog);
    }
    const elapsedSeconds = (performance.now() - started) / 1000;
    const after = hostTicks();
    const ok = settled.flatMap((item) => item.status === "fulfilled" ? [item.value] : []);
    const failures = settled.flatMap((item) => item.status === "rejected" ? [item.reason.message] : []);
    const aggregateTps = ok.reduce((sum, sample) => sum + sample.tokens, 0) / elapsedSeconds;
    const stage = {
      users, passed: ok.length, failures, elapsedSeconds: Number(elapsedSeconds.toFixed(2)),
      ttftMs: [0.5, 0.95, 0.99].map((q) => percentile(ok, "ttftMs", q)),
      totalMs: [0.5, 0.95, 0.99].map((q) => percentile(ok, "totalMs", q)),
      medianRequestTokensPerSecond: percentile(ok, "tokensPerSecond", 0.5),
      aggregateTokensPerSecond: Number(aggregateTps.toFixed(2)),
      hostCpuPercent: Math.round(100 * (1 - (after.idle - before.idle) / Math.max(after.total - before.total, 1))),
      hostPeakUsedMiB: Math.round(highestUsed / 1024 ** 2), requests: ok
    };
    results.push(stage);
    console.log(JSON.stringify({ ...stage, requests: undefined }));
    await writeFile(join(output, "stages.json"), JSON.stringify(results, null, 2));
    if (failures.length || stage.ttftMs[1] > 5000 || stage.totalMs[1] > 10000) {
      process.exitCode = 1;
      break;
    }
    await pause(500);
  }
  const cancelled = await generate(AbortSignal.timeout(20000), { cancelOnToken: true });
  const recovery = await generate(AbortSignal.timeout(20000));
  await writeFile(join(output, "recovery.json"), JSON.stringify({ cancelled, recovery }, null, 2));
} finally {
  if (server.exitCode === null) {
    await fetch(origin + "/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, keep_alive: 0 }),
      signal: AbortSignal.timeout(1500)
    }).then((response) => response.body?.cancel()).catch(() => {});
  }
  if (server.exitCode === null) server.kill();
  await stopped;
  await writeFile(join(output, "server.log"), logs);
}
