import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { withLoadStack } from "./fixture.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const localK6 = join(root, ".local/refactor-tools/k6/k6-v2.4.0-windows-amd64/k6.exe");
const k6 = process.env.NIPRAS_K6_PATH || (process.platform === "win32" ? localK6 : "k6");
const workload = fileURLToPath(new URL("./k6-api.js", import.meta.url));
const mode = process.argv[2] || "all";
assert.ok(["all", "login", "normal"].includes(mode), "Usage: node scripts/load/api.mjs [all|login|normal]");
const stages = (process.env.NIPRAS_LOAD_VUS || "1,10,25,50,100").split(",").map(Number);
const stageSeconds = Number(process.env.NIPRAS_LOAD_STAGE_SECONDS || 5);
const soakSeconds = Number(process.env.NIPRAS_LOAD_SOAK_SECONDS || 75);
assert.ok(stages.length <= 8 && stages.every((n, index) => Number.isInteger(n) && n > (stages[index - 1] ?? 0) && n <= 100));
assert.ok(Number.isInteger(stageSeconds) && stageSeconds >= 2 && stageSeconds <= 30);
assert.ok(Number.isInteger(soakSeconds) && soakSeconds >= 5 && soakSeconds <= 90);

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
const report = { engine: "k6", node: process.version, platform: process.platform, generatedAt: new Date().toISOString(), phases: [] };
const output = join(artifactRoot, `load-api-${report.generatedAt.replace(/[:.]/g, "-")}.json`);
try {
  if (mode !== "normal") {
    for (const vus of [1, 10, 25, 50]) {
      const limited = await withLoadStack(async (stack) => {
        if (vus === 1) report.passwordVerification = await stack.benchmarkHash();
        return phase(stack, "login", await stack.seedAccounts(vus), { vus, iterations: vus === 1 ? 5 : vus });
      });
      if (limited) {
        report.loginStop = `Rate limiter responded at ${vus} concurrent users`;
        report.unrunLoginConcurrency = [100, 250, 500, 1000, 2000];
        break;
      }
      if (vus === 50) throw new Error("Expected the unchanged per-IP login limiter to reject part of the 50-user stage");
    }
  }
  if (mode !== "login") await withLoadStack(async (stack) => {
    const accounts = await bootstrap(stack, Math.max(stages.at(-1), 20));
    report.authentication = "Distinct synthetic sessions signed before measurement and verified by actual route guards; cross-owner tutor access returned 404";
    for (const vus of stages) await phase(stack, "mixed", accounts, { vus, seconds: stageSeconds });
    const soakVus = Math.min(25, stages.at(-1));
    await phase(stack, "mixed", accounts, { label: "soak", vus: soakVus, seconds: soakSeconds });
    await delay(2000, undefined, { signal: stack.signal });
    await phase(stack, "mixed", accounts, { label: "recovery", vus: 1, seconds: stageSeconds });
    for (const vus of [1, 2, 5, 10, 20]) await phase(stack, "tutor", accounts, { vus, iterations: vus * 5 });
  });
} finally {
  await writeFile(output, JSON.stringify(report, null, 2));
  await Promise.all([rm(input, { force: true }), rm(summary, { force: true })]);
  await rmdir(temporary);
  console.log(`Report ${output}`);
}

async function phase(stack, profile, subjects, { vus, iterations, seconds, label = profile }) {
  const result = { profile, label, vus, iterations, seconds, exitCode: null, server: null, metrics: null };
  report.phases.push(result);
  await rm(summary, { force: true });
  await writeFile(input, JSON.stringify({ origin: stack.apiOrigin, profile, subjects, vus, iterations, seconds }), { mode: 0o600 });
  await stack.startMetrics();
  try {
    result.exitCode = await runK6(input, summary, AbortSignal.any([stack.signal, AbortSignal.timeout((seconds ? seconds + 10 : 32) * 1000)]));
  } finally {
    result.server = await stack.endMetrics();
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
  return compact.http429;
}
