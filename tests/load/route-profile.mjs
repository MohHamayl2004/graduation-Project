import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { Session } from "node:inspector/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../../", import.meta.url));
const load = createRequire(import.meta.url);
const routes = {
  publicHealth: "/",
  auth: "/api/auth/me",
  progress: "/api/progress/overview?days=7",
  progress90: "/api/progress/overview?days=90",
  plans: "/api/study-plan/plans"
};

function summary(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const percentile = (q) => sorted.length ? Number(sorted[Math.ceil(sorted.length * q) - 1].toFixed(3)) : null;
  return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99) };
}

function cpuSamples(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
  const selfTime = new Map();
  for (const [index, id] of (profile.samples || []).entries()) {
    selfTime.set(id, (selfTime.get(id) || 0) + profile.timeDeltas[index]);
  }
  return [...selfTime].map(([id, microseconds]) => {
    const { functionName, url, lineNumber } = nodes.get(id);
    return { functionName, url, line: lineNumber + 1, selfMs: microseconds / 1000 };
  }).filter(({ functionName }) => functionName !== "(idle)")
    .sort((left, right) => right.selfMs - left.selfMs).slice(0, 20);
}

async function profileChild(uri) {
  const database = new URL(uri);
  assert.equal(database.protocol, "mongodb:");
  assert.equal(database.hostname, "127.0.0.1");
  assert.match(database.pathname, /^\/nipras_load_test_[a-f\d]{24}$/);
  assert.ok(!database.username && !database.password);
  assert.equal(process.env.NODE_ENV, "test");
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  globalThis.fetch = () => { throw new Error("Profiling API egress is disabled"); };

  const backend = createRequire(new URL("../../backend/package.json", import.meta.url));
  const mongoose = backend("mongoose");
  const bcrypt = backend("bcrypt");
  const [{ createApp }, { signToken }] = await Promise.all([
    import("../../backend/app.js"), import("../../backend/services/tokenService.js")
  ]);
  await mongoose.connect(uri, { monitorCommands: true, serverSelectionTimeoutMS: 5000 });
  const models = mongoose.models;
  await Promise.all(["User", "Workspace", "Membership", "StudyPlan", "LearningAssessment", "LessonResult", "QuizResult"]
    .map((name) => models[name].init()));

  const byRequest = new AsyncLocalStorage();
  const completed = [];
  const timing = new Map();
  const driver = mongoose.connection.getClient();
  driver.on("commandStarted", (event) => {
    const sample = byRequest.getStore();
    if (sample && event.commandName === "find") {
      timing.set(event.requestId, { sample, name: event.command.find, start: performance.now() });
    }
  });
  const recordCommand = (event) => {
    const entry = timing.get(event.requestId);
    if (entry) entry.sample.queries.push({ collection: entry.name, ms: performance.now() - entry.start });
    timing.delete(event.requestId);
  };
  driver.on("commandSucceeded", recordCommand);
  driver.on("commandFailed", recordCommand);

  let measuring = false;
  const app = createApp();
  const json = app.response.json;
  app.response.json = function (body) {
    const sample = byRequest.getStore();
    if (!sample) return json.call(this, body);
    const started = performance.now();
    try { return json.call(this, body); }
    finally { sample.jsonSendMs = performance.now() - started; }
  };
  const server = createServer((req, res) => {
    if (!measuring) return app(req, res);
    const sample = { path: req.url, started: performance.now(), queries: [], jsonSendMs: 0 };
    res.once("finish", () => {
      sample.totalMs = performance.now() - sample.started;
      completed.push(sample);
    });
    return byRequest.run(sample, () => app(req, res));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const profiler = new Session();
  profiler.connect();
  await profiler.post("Profiler.enable");
  await profiler.post("Profiler.setSamplingInterval", { interval: 1000 });
  let before;
  let schoolBefore;

  const handlers = {
    ready: () => "http://127.0.0.1:" + server.address().port,
    async seed(school) {
      const count = school ? 50 : 102;
      const passwords = Array.from({ length: school ? count : 1 }, () => `Fixture-${randomBytes(14).toString("hex")}`);
      const hashes = [];
      for (let first = 0; first < passwords.length; first += 4) {
        hashes.push(...await Promise.all(passwords.slice(first, first + 4).map((password) => bcrypt.hash(password, 12))));
      }
      const accounts = await models.User.insertMany(Array.from({ length: count }, (_, index) => ({
        fullName: `طالب اختبار ${index}`, email: `profile-${index}@example.invalid`,
        passwordHash: hashes[school ? index : 0], stream: "scientific", grade: "12", city: "نابلس",
        subscription: { tier: "free", status: "FREE", startsAt: new Date(), expiresAt: new Date(Date.now() + 86400000) }
      })));
      const workspaces = await models.Workspace.insertMany(accounts.map((account) => ({
        ownerId: account._id, type: "PERSONAL", name: account.fullName, status: "ACTIVE"
      })));
      await models.Membership.insertMany(accounts.map((account, index) => ({
        userId: account._id, workspaceId: workspaces[index]._id, role: "OWNER"
      })));
      if (school) return {
        credentials: accounts.map(({ email }, index) => ({ email, password: passwords[index] })),
        existingToken: await signToken(accounts[0]._id),
        existingEmail: accounts[0].email
      };

      const populated = accounts[1]._id;
      const plans = (owner, count) => Array.from({ length: count }, (_, index) => ({
        owner, title: "Synthetic study plan", type: index % 2 ? "daily" : "weekly",
        status: index < count - 5 ? "active" : "archived",
        updatedAt: new Date(1_780_000_000_000 + index * 60_000),
        createdAt: new Date(1_780_000_000_000 + index * 60_000),
        lessonIds: ["synthetic-lesson"],
        generated: { sessions: Array.from({ length: 12 }, () => ({
          title: "Synthetic study session", description: "Study activity. ".repeat(15), durationMinutes: 25
        })) }
      }));
      const answers = Array.from({ length: 8 }, (_, index) => ({
        interactiveId: "synthetic-interactive", checkpointId: `q${index}`, choiceId: "a",
        correct: index % 2 === 0
      }));
      await models.StudyPlan.collection.insertMany([
        ...plans(populated, 180),
        ...accounts.slice(2).flatMap(({ _id }) => plans(_id, 4))
      ]);
      await models.LessonResult.collection.insertMany(Array.from({ length: 120 }, (_, index) => ({
        owner: populated, lessonId: `synthetic-lesson-${index}`, answers
      })));
      const quizAnswers = Array.from({ length: 10 }, (_, index) => ({
        questionId: `q${index}`, choice: "a", correct: index % 2 === 0
      }));
      await models.QuizResult.collection.insertMany(Array.from({ length: 1500 }, (_, index) => ({
        owner: populated, quizId: `synthetic-quiz-${index % 20}`, answers: quizAnswers,
        score: 50, correct: 5, total: 10, createdAt: new Date(1_780_000_000_000 + index * 60_000)
      })));
      await models.LearningAssessment.collection.insertOne({ owner: populated, version: "fixture", completedAt: new Date(), scores: {} });
      const [emptyToken, populatedToken, ...mixedTokens] = await Promise.all(accounts.map(({ _id }) => signToken(_id)));
      return { emptyToken, populatedToken, mixedTokens, ownerId: String(populated) };
    },
    async begin() {
      completed.length = 0;
      await profiler.post("Profiler.start");
      before = { cpu: process.cpuUsage(), elu: performance.eventLoopUtilization(), at: performance.now() };
      measuring = true;
    },
    schoolStart() {
      schoolBefore = { cpu: process.cpuUsage(), rss: process.memoryUsage.rss(), started: performance.now() };
    },
    schoolEnd() {
      const cpu = process.cpuUsage(schoolBefore.cpu);
      const wallMs = performance.now() - schoolBefore.started;
      return {
        wallMs, cpuCorePercent: (cpu.user + cpu.system) / (wallMs * 10),
        initialRss: schoolBefore.rss, finalRss: process.memoryUsage.rss()
      };
    },
    async end() {
      measuring = false;
      const cpu = process.cpuUsage(before.cpu);
      const wallMs = performance.now() - before.at;
      const elu = performance.eventLoopUtilization(before.elu);
      const { profile } = await profiler.post("Profiler.stop");
      const collections = new Map();
      for (const sample of completed) for (const query of sample.queries) {
        if (!collections.has(query.collection)) collections.set(query.collection, []);
        collections.get(query.collection).push(query.ms);
      }
      return {
        profile, cpuMs: (cpu.user + cpu.system) / 1000, wallMs, elu: elu.utilization,
        cpuCorePercent: (cpu.user + cpu.system) / (wallMs * 10),
        serverMs: summary(completed.map((sample) => sample.totalMs)),
        jsonSendMs: summary(completed.map((sample) => sample.jsonSendMs)),
        queriesPerRequest: summary(completed.map((sample) => sample.queries.length)),
        queries: Object.fromEntries([...collections].map(([name, rt]) => [name, summary(rt)]))
      };
    },
    async explain({ ownerId, candidates }) {
      const owner = new mongoose.Types.ObjectId(ownerId);
      const type = { $in: ["daily", "weekly"] };
      const plan = models.StudyPlan.collection;
      if (candidates) {
        await plan.createIndex({ owner: 1, createdAt: -1 }, { name: "load_candidate_owner_created" });
        await plan.createIndex({ owner: 1, updatedAt: -1 }, { name: "load_candidate_owner_updated" });
      }
      const queries = {
        currentPlan: plan.find({ owner, type, status: { $nin: ["archived", "completed"] } })
          .sort({ updatedAt: -1 }).limit(1),
        planList: plan.find({ owner, type }).sort({ createdAt: -1 }).limit(50),
        quizHistory: models.QuizResult.collection.find({ owner }),
        lessonResults: models.LessonResult.collection.find({ owner }),
        assessment: models.LearningAssessment.collection.find({ owner }).limit(1)
      };
      if (candidates) {
        queries.currentPlan.hint("load_candidate_owner_updated");
        queries.planList.hint("load_candidate_owner_created");
      }
      const result = {};
      for (const [name, query] of Object.entries(queries)) {
        const { queryPlanner, executionStats } = await query.explain("executionStats");
        const { nReturned, totalKeysExamined, totalDocsExamined, executionTimeMillis } = executionStats;
        result[name] = { nReturned, totalKeysExamined, totalDocsExamined, executionTimeMillis, winningPlan: queryPlanner.winningPlan };
      }
      return result;
    },
    async historyPayload(ownerId) {
      const owner = new mongoose.Types.ObjectId(ownerId);
      const collection = models.QuizResult.collection;
      const projectQuizSummaryFields = {
        $project: { _id: 0, quizId: 1, createdAt: 1, score: 1, correct: 1, total: 1 }
      };
      const totalBsonBytes = { $group: { _id: null, bytes: { $sum: { $bsonSize: "$$ROOT" } } } };
      const bytes = async (stages) => (await collection.aggregate([
        { $match: { owner } }, ...stages, totalBsonBytes
      ]).next()).bytes;
      return { fullDocumentsBsonBytes: await bytes([]), summaryFieldsBsonBytes: await bytes([projectQuizSummaryFields]) };
    }
  };
  process.on("message", async ({ id, name, argument }) => {
    try { process.send({ id, result: await handlers[name](argument) }); }
    catch (error) { process.send({ id, error: error.message }); }
  });
  process.send({ ready: true });
  await once(process, "disconnect");
  profiler.disconnect();
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  await mongoose.disconnect();
}

async function drive(school) {
  const binaryDirectory = join(project, ".local/refactor-tools/mongodb-binaries");
  const filename = process.env.MONGOMS_SYSTEM_BINARY ||
    join(binaryDirectory, (await readdir(binaryDirectory)).find((name) => /^mongod.*\.exe$/.test(name)));
  const { MongoMemoryReplSet } = load(process.env.NIPRAS_MONGOMS_MODULE ||
    join(project, ".local/refactor-tools/node_modules/mongodb-memory-server"));
  const mongo = await MongoMemoryReplSet.create({
    binary: { systemBinary: filename },
    replSet: { count: 1, ip: "127.0.0.1" }
  });
  const environment = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => /^(?:path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(name)));
  const child = fork(fileURLToPath(import.meta.url), ["worker"], {
    env: { ...environment, NODE_ENV: "test", NIPRAS_LOAD_URI: mongo.getUri(`nipras_load_test_${randomBytes(12).toString("hex")}`) },
    execArgv: [], stdio: ["ignore", "ignore", "inherit", "ipc"], windowsHide: true
  });
  const exited = once(child, "exit");
  let id = 0;
  const rpc = (name, argument) => new Promise((resolve, reject) => {
    const request = ++id;
    const timeout = setTimeout(() => {
      child.off("message", receive);
      reject(new Error(`Diagnostic command timed out: ${name}`));
    }, 15000);
    function receive(message) {
      if (message.id !== request) return;
      clearTimeout(timeout);
      child.off("message", receive);
      if (message.error) reject(new Error(message.error)); else resolve(message.result);
    }
    child.on("message", receive);
    child.send({ id: request, name, argument });
  });
  try {
    const [ready] = await once(child, "message", { signal: AbortSignal.timeout(15000) });
    assert.equal(ready.ready, true);
    const origin = await rpc("ready");
    const seed = await rpc("seed", school);
    const request = async (path, options, verify) => {
      const started = performance.now();
      const response = await fetch(origin + path, { ...options, redirect: "error", signal: AbortSignal.timeout(8000) });
      const body = await response.arrayBuffer();
      if (verify) verify(response.status, JSON.parse(new TextDecoder().decode(body)));
      return { status: response.status, retryAfter: response.headers.get("retry-after"),
        bytes: body.byteLength, ms: performance.now() - started };
    };
    const output = { at: new Date().toISOString(), node: process.version, snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, mode: school ? "school" : "routes" };
    const directory = resolve(process.env.NIPRAS_DIAGNOSTIC_DIR || join(project, ".local", "load-testing", "diagnostics"));
    await mkdir(directory, { recursive: true });
    const stamp = output.at.replaceAll(":", "-");
    if (school) {
      await rpc("schoolStart");
      const wave = await Promise.all(seed.credentials.map((credentials) => request("/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(credentials)
      }, (status, body) => {
        if (status === 200) {
          assert.equal(body.user.email, credentials.email);
          assert.equal(typeof body.token, "string");
        }
        else if (status === 429) assert.equal(body.code, "AUTH_RATE_LIMITED");
      })));
      output.express = await rpc("schoolEnd");
      output.statuses = Object.fromEntries([...new Set(wave.map(({ status }) => status))]
        .map((code) => [code, { durationMs: summary(wave.filter(({ status }) => status === code).map(({ ms }) => ms)),
          retryAfterSeconds: [...new Set(wave.filter(({ status }) => status === code).map(({ retryAfter }) => retryAfter))] }]));
      output.samples = wave;
      output.existingSession = await request(routes.auth, { headers: { authorization: "Bearer " + seed.existingToken } }, (status, body) => {
        assert.equal(status, 200);
        assert.equal(body.user.email, seed.existingEmail);
      });
    } else {
      output.phases = [];
      output.explain = await rpc("explain", { ownerId: seed.ownerId });
      output.historyPayload = await rpc("historyPayload", seed.ownerId);
      output.progressDateRanges = {};
      for (const [days, path] of [[7, routes.progress], [90, routes.progress90]]) {
        const options = { headers: { authorization: "Bearer " + seed.populatedToken } };
        await request(path, options, (status, body) => {
          assert.equal(status, 200);
          assert.equal(body.periodDays, days);
          output.progressDateRanges[days] = body.metrics.quizAttempts;
        });
      }
      for (const [cohort, token] of [["empty", seed.emptyToken], ["populated", seed.populatedToken]]) {
        for (const [route, path] of Object.entries(routes)) {
          const options = { headers: { authorization: "Bearer " + token } };
          for (let index = 0; index < 5; index++) await request(path, options);
          await rpc("begin");
          const responses = [];
          for (let index = 0; index < 35; index++) responses.push(await request(path, options));
          const { profile, ...counts } = await rpc("end");
          assert.ok(responses.every(({ status }) => status === 200));
          const profileFile = `${stamp}-${cohort}-${route}.cpuprofile`;
          await writeFile(join(directory, profileFile), JSON.stringify(profile));
          output.phases.push({ cohort, route, profileFile, ...counts, cpuSamples: cpuSamples(profile),
            clientMs: summary(responses.map(({ ms }) => ms)), responseBytes: summary(responses.map(({ bytes }) => bytes)) });
        }
      }
      const mixedRoutes = [routes.auth, "/api/billing", routes.progress, routes.plans,
        "/api/lesson-books/1-1/progress", "/api/math-unit/lessons", "/api/lesson-videos"];
      await rpc("begin");
      const mixedStarted = performance.now();
      const batches = await Promise.all(seed.mixedTokens.map(async (token, index) => {
        const responses = [];
        const headers = { authorization: "Bearer " + token };
        let page = 1;
        while (performance.now() - mixedStarted < 6000) {
          for (const path of mixedRoutes) responses.push(await request(path, { headers }));
          responses.push(await request("/api/lesson-books/1-1/progress", {
            method: "PUT", headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({ page })
          }));
          page = 1 + (page + index) % 3;
          await delay(750);
        }
        return responses;
      }));
      const { profile, ...counts } = await rpc("end");
      const profileFile = `${stamp}-100-client-mix.cpuprofile`;
      await writeFile(join(directory, profileFile), JSON.stringify(profile));
      const responses = batches.flat();
      output.mixedDiagnostic = { clients: seed.mixedTokens.length, driveMs: performance.now() - mixedStarted,
        profileFile, ...counts, cpuSamples: cpuSamples(profile),
        non200: responses.filter(({ status }) => status !== 200).length,
        clientMs: summary(responses.map(({ ms }) => ms)) };
      output.candidateExplain = await rpc("explain", { ownerId: seed.ownerId, candidates: true });
      output.cohorts = { empty: {}, populated: { studyPlans: 180, lessonResults: 120, quizResults: 1500 } };
    }
    const file = join(directory, `${stamp}-${output.mode}.json`);
    await writeFile(file, JSON.stringify(output, null, 2));
    console.log(file);
  } finally {
    if (child.connected) child.disconnect();
    const timer = setTimeout(() => child.kill(), 3000);
    try { await exited; } finally { clearTimeout(timer); await mongo.stop(); }
  }
}

if (process.argv[2] === "worker") await profileChild(process.env.NIPRAS_LOAD_URI);
else await drive(process.argv[2] === "school");
