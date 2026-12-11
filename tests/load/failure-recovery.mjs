import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, mkdir, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../../", import.meta.url));
const mongoModule = process.env.NIPRAS_MONGOMS_MODULE ||
  resolve(root, ".local/refactor-tools/node_modules/mongodb-memory-server");
const mongoDirectory = resolve(root, ".local/refactor-tools/mongodb-binaries");
const binaryName = process.env.MONGOMS_SYSTEM_BINARY ||
  (await readdir(mongoDirectory)).find((name) => /^mongod(?:[-\w.]*\d)?(?:\.exe)?$/.test(name));
assert.ok(binaryName, "Set MONGOMS_SYSTEM_BINARY to an installed test MongoDB binary");
const systemBinary = resolve(mongoDirectory, binaryName);
await access(systemBinary);
const { MongoMemoryReplSet } = require(mongoModule);
const results = { snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, startedAt: new Date().toISOString(), cases: [] };
const output = resolve(".local/load-testing");
await mkdir(output, { recursive: true });

const fixtureFile = fileURLToPath(new URL("./fixture-server.mjs", import.meta.url));
const runtimeEnvironment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  /^(?:path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(name)));

function launch(uri) {
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/nipras_load_test_[a-f0-9]{24}\?/);
  const child = fork(fixtureFile, [], {
    env: { ...runtimeEnvironment, NODE_ENV: "test", NIPRAS_LOAD_URI: uri },
    execArgv: [],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    windowsHide: true
  });
  const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
  let id = 0;
  const call = (action, value) => new Promise((resolve, reject) => {
    const callId = ++id;
    const timer = setTimeout(() => finish(new Error(`Fixture ${action} timed out`)), 15_000);
    const onExit = () => finish(new Error(`Fixture exited during ${action}`));
    const onMessage = (message) => {
      if (message.id !== callId) return;
      finish(message.ok ? null : new Error(message.error), message.value);
    };
    function finish(error, response) {
      clearTimeout(timer);
      child.off("message", onMessage);
      child.off("exit", onExit);
      if (error) reject(error);
      else resolve(response);
    }
    child.on("message", onMessage);
    child.once("exit", onExit);
    child.send({ id: callId, action, value }, (error) => { if (error) finish(error); });
  });
  return {
    call,
    async stop(force = false) {
      if (force) child.kill("SIGKILL");
      else if (child.connected) child.disconnect();
      const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
      try { return await exited; } finally { clearTimeout(timer); }
    }
  };
}

async function probe(name, origin, path, { token, method = "GET", data } = {}) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const start = performance.now();
  let sample;
  let json;
  try {
    const response = await fetch(new URL(path, origin), {
      method, redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { "Content-Type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined
    });
    json = await response.json().catch(() => null);
    sample = { status: response.status, code: json?.code, page: json?.progress?.lastPage };
  } catch (error) {
    sample = { transportError: error.cause?.code || error.name };
  }
  results.cases.push({ name, ...sample, durationMs: Math.round(performance.now() - start) });
  return { ...sample, json };
}

const progress = "/api/lesson-books/1-1/progress";
let mongo;
let api;
try {
  mongo = await MongoMemoryReplSet.create({ binary: { systemBinary }, replSet: { count: 1, ip: "127.0.0.1" } });
  const uri = mongo.getUri("nipras_load_test_" + randomBytes(12).toString("hex"));
  api = launch(uri);
  const origin = await api.call("ready");
  const [student] = await api.call("seed", { count: 1, preAuthenticate: false });
  const credentials = { email: student.email, password: student.password };
  const login = (name, base) => probe(name, base, "/api/auth/login", { method: "POST", data: credentials });
  const firstLogin = await login("initial-login", origin);
  assert.equal(firstLogin.status, 200);
  const token = firstLogin.json.token;
  assert.equal((await probe("save-before-failure", origin, progress, { token, method: "PUT", data: { page: 2 } })).page, 2);

  assert.ok(await mongo.stop({ doCleanup: false, force: false }), "Failed to stop the disposable MongoDB");
  assert.equal((await probe("root-during-db-outage", origin, "/")).status, 200);
  const failedWrite = await probe("write-during-db-outage", origin, progress, { token, method: "PUT", data: { page: 3 } });
  assert.ok(failedWrite.status >= 500 || failedWrite.transportError, "Outage write was reported successful");
  const dbRestartAt = performance.now();
  await mongo.start();
  await mongo.waitUntilRunning();
  assert.equal(mongo.getUri(new URL(uri).pathname.slice(1)), uri, "DB recovery must use the same socket and database");
  const afterDb = await probe("read-after-db-recovery", origin, progress, { token });
  results.dbRestartToSuccessfulReadMs = Math.round(performance.now() - dbRestartAt);
  assert.equal(afterDb.status, 200);
  assert.equal(afterDb.page, 2, "Failed outage write must not replace persisted progress");
  assert.equal((await probe("retry-after-db-recovery", origin, progress, { token, method: "PUT", data: { page: 3 } })).page, 3);

  results.backendExit = await api.stop(true);
  api = undefined;
  assert.ok((await probe("root-after-backend-kill", origin, "/")).transportError, "Killed backend still accepted requests");
  const apiRestartAt = performance.now();
  api = launch(uri);
  const replacement = await api.call("ready");
  const newLogin = await login("login-after-backend-restart", replacement);
  assert.equal(newLogin.status, 200);
  assert.equal(newLogin.json.user._id, student.userId);
  const afterApi = await probe("read-after-backend-restart", replacement, progress, { token: newLogin.json.token });
  results.backendRestartToSuccessfulReadMs = Math.round(performance.now() - apiRestartAt);
  assert.equal(afterApi.page, 3);
  results.status = "passed";
} catch (error) {
  results.status = "failed";
  results.failedCheck = error.message;
  process.exitCode = 1;
} finally {
  try {
    await api?.stop();
  } finally {
    await mongo?.stop();
    const artifact = resolve(output, `failure-recovery-${Date.now()}.json`);
    await writeFile(artifact, JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ artifact, status: results.status }));
  }
}
