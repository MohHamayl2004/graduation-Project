import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFile, mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { withLoadStack } from "./fixture.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const localK6 = join(root, ".local/refactor-tools/k6/k6-v2.4.0-windows-amd64/k6.exe");
const k6 = process.env.NIPRAS_K6_PATH || (process.platform === "win32" ? localK6 : "k6");
const workload = fileURLToPath(new URL("./k6-api.js", import.meta.url));
const mode = process.argv[2] || "all";
assert.ok(["all", "login", "normal", "gradual", "capacity", "soak"].includes(mode), "Usage: node tests/load/api.mjs [all|login|normal|gradual|capacity|soak]");
const stages = (process.env.NIPRAS_LOAD_VUS || (mode === "capacity" ? "100,125,150,175,200,225,250" : "1,10,25,50,100")).split(",").map(Number);
const stageSeconds = Number(process.env.NIPRAS_LOAD_STAGE_SECONDS || (mode === "capacity" ? 120 : 5));
const mix = process.env.NIPRAS_LOAD_PROFILE || "normal";
assert.ok(["light", "normal", "heavy"].includes(mix));
const soakSeconds = Number(process.env.NIPRAS_LOAD_SOAK_SECONDS || (mode === "soak" ? 1800 : 75));
const requestedSoakVus = Number(process.env.NIPRAS_LOAD_SOAK_VUS || (mode === "soak" ? 100 : 25));
const confirmationSeconds = Number(process.env.NIPRAS_CAPACITY_CONFIRM_SECONDS || 300);
assert.ok(stages.length <= 8 && stages.every((n, index) => Number.isInteger(n) && n > (stages[index - 1] ?? 0) && n <= 250));
assert.ok(Number.isInteger(stageSeconds) && stageSeconds >= 2 && stageSeconds <= (mode === "capacity" ? 240 : 30));
assert.ok(Number.isInteger(soakSeconds) && soakSeconds >= 5 && soakSeconds <= (mode === "soak" ? 3600 : 240));
assert.ok(Number.isInteger(confirmationSeconds) && confirmationSeconds >= 60 && confirmationSeconds <= 600);

assert.ok(Number.isInteger(requestedSoakVus) && requestedSoakVus >= 1 && requestedSoakVus <= 100);

async function runK6(input, summary, signal) {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(?:path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(name)));
  const env = { ...inherited, K6_NO_USAGE_REPORT: "true" };
  const args = ["run", "--no-usage-report", "--include-system-env-vars=false", "--quiet", "--no-color", "--log-output=stderr",
    "--env", `NIPRAS_LOAD_INPUT=${input}`, "--env", `NIPRAS_LOAD_SUMMARY=${summary}`, workload];
  return await new Promise((resolve, reject) => {
    const child = spawn(k6, args, { env, signal, stdio: ["ignore", "ignore", "inherit"], windowsHide: true });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code));
  });
}

async function bootstrap({ apiOrigin, seedAuthenticatedAccounts, signal }, count) {
  const users = await seedAuthenticatedAccounts(count);
  const sessions = [];
  const post = async (path, data, token) => {
    const res = await fetch(`${apiOrigin}${path}`, {
      method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(data)
    });
    assert.ok(res.ok, `Fixture bootstrap ${path} returned HTTP ${res.status}`);
    return res.json();
  };
  for (let first = 0; first < users.length; first += 4) {
    const batch = await Promise.all(users.slice(first, first + 4).map(async ({ token, userId }) => {
      const { chat } = await post("/api/tutor/chats", {}, token);
      assert.equal(typeof chat.id, "string");
      return { token, userId, chatId: chat.id };
    }));
    sessions.push(...batch);
  }
  const attempt = await fetch(`${apiOrigin}/api/tutor/chats/${sessions[0].chatId}`, {
    headers: { Authorization: `Bearer ${sessions[1].token}` }, redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])
  });
  assert.equal(attempt.status, 404);
  await attempt.body.cancel();
  return sessions;
}

const artifactRoot = join(root, ".local", "load-testing");
await mkdir(artifactRoot, { recursive: true });
const temporary = await mkdtemp(join(artifactRoot, "nipras-k6-"));
const input = join(temporary, "input.json");
const summary = join(temporary, "summary.json");
const report = { mode, mix, snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, engine: "k6", node: process.version, platform: process.platform, generatedAt: new Date().toISOString(), phases: [] };
const output = join(artifactRoot, `load-api-${report.generatedAt.replace(/[:.]/g, "-")}.json`);
const telemetry = output.replace(/\.json$/, "-telemetry.jsonl");
try {
  if (["all", "login", "gradual"].includes(mode)) {
    for (const vus of [1, 10, 25, 50]) {
      const limited = await withLoadStack(async (stack) => {
        if (vus === 1) report.passwordVerification = await stack.benchmarkHash();
        return phase(stack, "login", await stack.seedAccounts(vus), { vus, iterations: vus, label: mode === "gradual" ? "gradual" : "spike" });
      });
      if (limited.rateLimited) {
        report.loginStop = `Rate limiter responded at ${vus} concurrent users`;
        report.unrunLoginConcurrency = [100, 250, 500, 1000, 2000];
        break;
      }
      if (limited.acceptedP95 >= 2000) {
        report.loginStop = `Accepted login p95 reached 2 seconds at ${vus} attempts`;
        break;
      }
      if (vus === 50) throw new Error("Expected the unchanged per-IP login limiter to reject part of the 50-user stage");
    }
  }
  if (!["login", "gradual"].includes(mode)) await withLoadStack(async (stack) => {
    const accounts = await bootstrap(stack, Math.max(stages.at(-1), requestedSoakVus, 20));
    report.authentication = "Distinct synthetic sessions signed before measurement and verified by actual route guards; cross-owner tutor access returned 404";
    if (mode === "soak") {
      await stack.startSlowQueries();
      await phase(stack, "mixed", accounts, { label: "soak", vus: requestedSoakVus, seconds: soakSeconds });
      await delay(2000, undefined, { signal: stack.signal });
      await phase(stack, "mixed", accounts, { label: "recovery", vus: 1, seconds: stageSeconds });
      return;
    }
    const passing = [];
    for (const vus of stages) {
      if (mode === "capacity" && vus > 200 && report.firstOverBudgetVus != null) break;
      const run = await phase(stack, "mixed", accounts, { vus, seconds: stageSeconds });
      if (run.p95 >= 500) {
        report.firstOverBudgetVus ??= vus;
        if (mode === "capacity") continue;
        report.mixedStop = `API latency budget exceeded at ${vus} VUs`;
        break;
      }
      passing.push(vus);
    }
    if (mode === "capacity") {
      report.highestPassingStageVus = passing.at(-1) ?? null;
      report.highestConfirmedVus = null;
      for (const vus of passing.reverse()) {
        await delay(2000, undefined, { signal: stack.signal });
        const confirmation = await phase(stack, "mixed", accounts, { label: "confirmation", vus, seconds: confirmationSeconds });
        if (confirmation.p95 < 500) {
          report.highestConfirmedVus = vus;
          break;
        }
      }
    } else if (passing.length) {
      await phase(stack, "mixed", accounts, { label: "soak", vus: Math.min(requestedSoakVus, passing.at(-1)), seconds: soakSeconds });
    }
    await delay(2000, undefined, { signal: stack.signal });
    await phase(stack, "mixed", accounts, { label: "recovery", vus: 1, seconds: stageSeconds });
    if (mode !== "capacity" && process.env.NIPRAS_SKIP_TUTOR !== "1") {
      for (const vus of [1, 2, 5, 10, 20]) await phase(stack, "tutor", accounts, { vus, iterations: vus * 5 });
    }
  }, { deadlineMs: (mode === "soak" ? soakSeconds + 180 : mode === "capacity" ? Math.min(3900, (stageSeconds + confirmationSeconds + 2) * stages.length + 120) : 480) * 1000 });
} finally {
  await writeFile(output, JSON.stringify(report, null, 2));
  await Promise.all([rm(input, { force: true }), rm(summary, { force: true })]);
  await rmdir(temporary);
  console.log(`Report ${output}`);
}

async function phase(stack, profile, subjects, { vus, iterations, seconds, label = profile }) {
  const result = { profile, label, vus, iterations, seconds, startedAt: new Date().toISOString(), exitCode: null, server: null, metrics: null };
  report.phases.push(result);
  await rm(summary, { force: true });
  await writeFile(input, JSON.stringify({ origin: stack.apiOrigin, profile, subjects, vus, iterations, seconds, mix, label }), { mode: 0o600 });
  await stack.startMetrics();
  const collect = mode === "soak" && label === "soak";
  let pending;
  let samplingError;
  async function sample() {
    const value = await stack.sampleMetrics();
    await appendFile(telemetry, JSON.stringify(value) + "\n");
  }
  const timer = collect && setInterval(() => {
    if (pending) return;
    pending = sample().catch(error => { samplingError = error.message; }).finally(() => { pending = undefined; });
  }, 60_000);
  try {
    if (collect) {
      await sample();
      console.log(`Soak telemetry ${telemetry}`);
    }
    result.exitCode = await runK6(input, summary, AbortSignal.any([stack.signal, AbortSignal.timeout((seconds ? seconds + 10 : 32) * 1000)]));
  } finally {
    if (timer) {
      clearInterval(timer);
      await pending;
      await sample().catch(error => { samplingError = error.message; });
      if (samplingError) result.samplingError = samplingError;
    }
    result.server = await stack.endMetrics();
    result.finishedAt = new Date().toISOString();
  }
  const data = JSON.parse(await readFile(summary, "utf8"));
  result.metrics = Object.fromEntries(Object.entries(data.metrics).map(([name, metric]) => [name, metric.values]));
  const { metrics } = result;
  const compact = {
    profile, label, vus, iterations: metrics.iterations?.count, seconds, code: result.exitCode,
    http200: metrics.nipras_status_200?.count ?? 0,
    http429: metrics.nipras_status_429?.count ?? 0,
    other: metrics.nipras_status_other?.count ?? 0,
    p95Ms: metrics.nipras_request_ms?.["p(95)"],
    acceptedP95Ms: metrics.nipras_status_200_ms?.["p(95)"],
    limitedP95Ms: metrics.nipras_status_429_ms?.["p(95)"],
    requestsPerSecond: metrics.http_reqs?.rate,
    checksFailed: metrics.checks?.fails,
    cpuPercentOfOneCore: result.server.cpuPercentOfOneCore,
    eventLoopP95Ms: result.server.eventLoopP95Ms,
    eventLoopMaxMs: result.server.eventLoopMaxMs,
    peakRssBytes: result.server.peakRssBytes
  };
  console.log(JSON.stringify(compact));
  assert.equal(result.exitCode, 0, `k6 failed in ${profile}/${vus}`);
  if (iterations) assert.equal(metrics.iterations.count, iterations, `k6 iterations interrupted in ${profile}/${vus}`);
  assert.equal(compact.checksFailed, 0, `Response checks failed in ${profile}/${vus}`);
  return { rateLimited: compact.http429, acceptedP95: compact.acceptedP95Ms, p95: profile === "mixed" ? Math.max(...Object.entries(metrics).filter(([name]) => /^nipras_(account|billing|progress|plans|book|book_write|math|videos)_ms$/.test(name)).map(([, values]) => values["p(95)"])) : compact.p95Ms };
}
