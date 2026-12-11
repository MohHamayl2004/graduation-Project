import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

const url = new URL(process.env.NIPRAS_MODEL_ORIGIN);
assert.equal(url.protocol, "http:");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/");
assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash);
const model = process.env.NIPRAS_MODEL_ID;
assert.ok(model, "Set the exact served model ID");
const stages = (process.env.NIPRAS_MODEL_STAGES || "1,2,5").split(",").map(Number);
assert.ok(stages.length <= 5 && stages.every((n, i) => Number.isInteger(n) && n > (stages[i - 1] ?? 0) && n <= 20));
const results = { snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, model, stages: [] };
await mkdir(".local/load-testing", { recursive: true });
try {
  for (const inFlight of stages) {
    const samples = await Promise.allSettled(Array.from({ length: inFlight }, async () => {
      const started = performance.now();
      const response = await fetch(new URL("/v1/chat/completions", url), {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(45000),
        headers: { "Content-Type": "application/json", ...(process.env.NIPRAS_MODEL_KEY && { Authorization: `Bearer ${process.env.NIPRAS_MODEL_KEY}` }) },
        body: JSON.stringify({ model, max_tokens: 64, stream: true, messages: [{ role: "user", content: "Explain the difference between average and instantaneous rate of change in two sentences." }] })
      });
      assert.ok(response.ok, `Model returned HTTP ${response.status}`);
      let firstTokenMs;
      let finished = false;
      let buffer = "";
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") { finished = true; continue; }
          if (JSON.parse(data).choices?.[0]?.delta?.content && firstTokenMs === undefined) firstTokenMs = performance.now() - started;
        }
      }
      assert.ok(finished && firstTokenMs !== undefined, "Incomplete model stream");
      return { firstTokenMs, totalMs: performance.now() - started };
    }));
    results.stages.push({ inFlight, samples: samples.map((sample) => sample.status === "fulfilled" ? sample.value : { error: sample.reason.message }) });
    if (samples.some(({ status }) => status === "rejected")) {
      process.exitCode = 1;
      break;
    }
  }
} finally {
  await writeFile(".local/load-testing/real-model-" + Date.now() + ".json", JSON.stringify(results, null, 2));
}
