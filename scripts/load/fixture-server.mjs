import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";

const requireBackend = createRequire(new URL("../../backend/package.json", import.meta.url));
const bcrypt = requireBackend("bcryptjs");
const mongoose = requireBackend("mongoose");
const db = new URL(process.env.NIPRAS_LOAD_URI);
assert.equal(process.env.NODE_ENV, "test");
assert.equal(db.protocol, "mongodb:");
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/nipras_load_test_[a-f0-9]{24}$/);
assert.ok(!db.username && !db.password);

const fixtureAnswer = "هذا جواب اختباري للتأكد من البث.";
const mockProvider = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/v1/tutor/stream" || req.headers["x-nipras-service-key"] !== process.env.AI_SERVICE_KEY) {
    req.resume();
    res.writeHead(404).end();
    return;
  }
  for await (const _chunk of req) { /* Drain only synthetic fixture requests. */ }
  await delay(15);
  res.writeHead(200, { "Content-Type": "application/x-ndjson" });
  res.write(JSON.stringify({ type: "meta", model: "load-fixture" }) + "\n");
  await delay(15);
  res.write(JSON.stringify({ type: "delta", text: fixtureAnswer }) + "\n");
  res.end(JSON.stringify({ type: "done", answer: fixtureAnswer, found: false, refused: false, warnings: [], seconds: .03 }) + "\n");
});
mockProvider.listen(0, "127.0.0.1");
await once(mockProvider, "listening");
const aiOrigin = `http://127.0.0.1:${mockProvider.address().port}`;
Object.assign(process.env, {
  JWT_SECRET: randomBytes(48).toString("hex"),
  AI_SERVICE_PROVIDER: "rag",
  AI_SERVICE_URL: aiOrigin,
  AI_SERVICE_KEY: randomBytes(32).toString("hex"),
  AI_TIMEOUT_MS: "6000",
  NIPRAS_STT_PROVIDER: "qwen",
  NIPRAS_TTS_PROVIDER: "fish"
});
const fetchLocal = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== aiOrigin) throw new Error("Load fixture blocked an external request");
  return fetchLocal(input, { ...init, redirect: "error" });
};

const apiReady = (async () => {
  const { createApp } = await import("../../backend/app.js");
  await mongoose.connect(db.href, { serverSelectionTimeoutMS: 5000 });
  const api = createApp().listen(0, "127.0.0.1");
  await once(api, "listening");
  return api;
})();

let monitor;
let sampling;
let peakRSS;
let baseline;
const mongoStatus = async () => {
  const status = await mongoose.connection.db.admin().command({ serverStatus: 1 });
  return { operations: status.opcounters, connections: status.connections };
};
const commands = {
  async ready() {
    return `http://127.0.0.1:${(await apiReady).address().port}`;
  },
  async seed({ count, preAuthenticate }) {
    assert.ok(Number.isInteger(count) && count >= 1 && count <= 1000);
    await apiReady;
    const [{ default: User }, { default: Workspace }, { default: Membership }] = await Promise.all([
      import("../../backend/models/User.js"), import("../../backend/models/Workspace.js"), import("../../backend/models/Membership.js")
    ]);
    await Promise.all([User.init(), Workspace.init(), Membership.init()]);
    const password = `Fixture-${randomBytes(18).toString("hex")}`;
    const passwordHash = await bcrypt.hash(password, 12);
    const started = new Date();
    const expires = new Date(started.getTime() + 7 * 86_400_000);
    const accounts = await User.insertMany(Array.from({ length: count }, (_, index) => ({
      fullName: `طالب تحميل ${index + 1}`,
      email: `load-${randomBytes(12).toString("hex")}@example.invalid`,
      passwordHash, stream: "scientific", grade: "12", city: "نابلس",
      subscription: { tier: "free", status: "FREE", startsAt: started, expiresAt: expires }
    })));
    const workspaces = await Workspace.insertMany(accounts.map(({ _id, fullName }) => ({ ownerId: _id, type: "PERSONAL", name: fullName, status: "ACTIVE" })));
    await Membership.insertMany(accounts.map(({ _id }, index) => ({ userId: _id, workspaceId: workspaces[index]._id, role: "OWNER" })));
    if (!preAuthenticate) return accounts.map(({ _id, email }) => ({ userId: String(_id), email, password }));
    const { signToken } = await import("../../backend/services/tokenService.js");
    return Promise.all(accounts.map(async ({ _id }) => ({ userId: String(_id), token: await signToken(_id) })));
  },
  async benchmarkHash() {
    const password = `Fixture-${randomBytes(18).toString("hex")}`;
    const hash = await bcrypt.hash(password, 12);
    const wallMs = [];
    const cpuMs = [];
    for (let iteration = 0; iteration < 5; iteration++) {
      const started = performance.now();
      const before = process.cpuUsage();
      assert.ok(await bcrypt.compare(password, hash));
      const { user, system } = process.cpuUsage(before);
      wallMs.push(performance.now() - started);
      cpuMs.push((user + system) / 1000);
    }
    return { cost: 12, wallMs, cpuMs };
  },
  async startMetrics() {
    assert.ok(!monitor, "A metrics sample is already active");
    const mongo = await mongoStatus();
    monitor = monitorEventLoopDelay({ resolution: 10 });
    peakRSS = process.memoryUsage.rss();
    baseline = { at: performance.now(), rss: peakRSS, cpu: process.cpuUsage(), eventLoop: performance.eventLoopUtilization(), mongo };
    monitor.enable();
    sampling = setInterval(() => { peakRSS = Math.max(peakRSS, process.memoryUsage.rss()); }, 100);
    sampling.unref();
  },
  async endMetrics() {
    assert.ok(monitor, "No active metrics sample");
    const cpu = process.cpuUsage(baseline.cpu);
    const elapsedMs = performance.now() - baseline.at;
    const rss = process.memoryUsage.rss();
    const result = {
      wallMs: elapsedMs,
      cpuMs: (cpu.user + cpu.system) / 1000,
      cpuPercentOfOneCore: (cpu.user + cpu.system) / (elapsedMs * 10),
      peakRssBytes: Math.max(peakRSS, rss),
      initialRssBytes: baseline.rss,
      finalRssBytes: rss,
      eventLoopUtilization: performance.eventLoopUtilization(baseline.eventLoop).utilization,
      eventLoopP95Ms: monitor.percentile(95) / 1e6,
      eventLoopMaxMs: monitor.max / 1e6
    };
    monitor.disable();
    monitor = undefined;
    clearInterval(sampling);
    const ending = await mongoStatus();
    result.mongo = {
      operations: Object.fromEntries(Object.entries(ending.operations).map(([name, count]) => [name, Number(count) - Number(baseline.mongo.operations[name] || 0)])),
      initialConnections: Number(baseline.mongo.connections.current),
      finalConnections: Number(ending.connections.current)
    };
    return result;
  }
};

process.on("message", async ({ id, action, value }) => {
  try {
    assert.ok(Object.hasOwn(commands, action));
    process.send?.({ id, ok: true, value: await commands[action](value) });
  } catch (error) {
    process.send?.({ id, ok: false, error: error.message });
  }
});
process.once("disconnect", async () => {
  try {
    const api = await apiReady;
    api.closeAllConnections();
    api.close();
  } finally {
    mockProvider.closeAllConnections();
    mockProvider.close();
    await mongoose.disconnect();
  }
});
