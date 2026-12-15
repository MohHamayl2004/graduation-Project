import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

export function createAiMock({ key, latencyMs = 15, slots = 4, queueLimit = 24 }) {
  const statistics = { active: 0, peak: 0, queued: 0, cancelled: 0, overflow: 0 };
  const queue = [];
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/tutor/stream" || req.headers["x-nipras-service-key"] !== key) {
      req.resume();
      res.writeHead(404).end();
      return;
    }
    const text = (await Array.fromAsync(req)).map(String).join("");
    const mode = JSON.parse(text).question;
    if (mode === "fixture unavailable") {
      res.writeHead(503).end();
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    res.once("close", () => {
      if (!res.writableEnded) {
        statistics.cancelled++;
        controller.abort();
      }
    });
    let release;
    try {
      if (statistics.active >= slots) {
        if (queue.length >= queueLimit) {
          statistics.overflow++;
          res.writeHead(503).end();
          return;
        }
        statistics.queued++;
        await new Promise((resolve, reject) => {
          const resume = () => {
            signal.removeEventListener("abort", cancel);
            resolve();
          };
          const cancel = () => {
            queue.splice(queue.indexOf(resume), 1);
            reject(signal.reason);
          };
          queue.push(resume);
          signal.addEventListener("abort", cancel, { once: true });
        });
      } else {
        statistics.active++;
        statistics.peak = Math.max(statistics.peak, statistics.active);
      }
      release = () => {
        const next = queue.shift();
        if (next) next();
        else statistics.active--;
      };
      await delay(mode === "fixture timeout" ? 10000 : mode === "fixture slow" ? 220 : latencyMs, undefined, { signal });
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      res.write(JSON.stringify({ type: "meta", model: "load-fixture" }) + "\n");
      const answer = "Synthetic tutor response.";
      await delay(mode === "fixture cancel" ? 2000 : latencyMs, undefined, { signal });
      res.write(JSON.stringify({ type: "delta", text: answer }) + "\n");
      if (mode === "fixture incomplete") res.end();
      else res.end(JSON.stringify({ type: "done", answer, found: false, refused: false, warnings: [], seconds: 0.03 }) + "\n");
    } catch (error) {
      if (!signal.aborted) res.destroy(error);
    } finally {
      release?.();
    }
  });
  return { server, statistics };
}
