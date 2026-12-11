import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fromRoot = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const require = createRequire(import.meta.url);

export async function withLoadStack(run, { deadlineMs = 8 * 60_000 } = {}) {
  if (!Number.isInteger(deadlineMs) || deadlineMs < 1000 || deadlineMs > 66 * 60_000) {
    throw new Error("Fixture deadline must be between one second and 66 minutes.");
  }
  const binaryDirectory = process.env.MONGOMS_DOWNLOAD_DIR || fromRoot(".local/refactor-tools/mongodb-binaries");
  const cachedBinary = async () => (await readdir(binaryDirectory)).find((name) => /^mongod(?:[-\w.]*\d)?(?:\.exe)?$/.test(name));
  const filename = process.env.MONGOMS_SYSTEM_BINARY || await cachedBinary();
  if (!filename) throw new Error("A locally installed mongod binary is required. The fixture never downloads one.");
  const module = process.env.NIPRAS_MONGOMS_MODULE || fromRoot(".local/refactor-tools/node_modules/mongodb-memory-server");
  const { MongoMemoryReplSet } = require(module);
  const mongo = await MongoMemoryReplSet.create({
    binary: { systemBinary: resolve(binaryDirectory, filename) },
    replSet: { count: 1, ip: "127.0.0.1" }
  });
  const controller = new AbortController();
  const interrupt = () => controller.abort(new Error("Load fixture was interrupted"));
  const timeout = setTimeout(interrupt, deadlineMs);
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  let child;
  let exited;
  try {
    const runtimeEnvironment = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
      /^(?:path|systemroot|windir|temp|tmp|home|userprofile)$/i.test(name)));
    child = fork(fileURLToPath(new URL("./fixture-server.mjs", import.meta.url)), [], {
      env: { ...runtimeEnvironment, NODE_ENV: "test", NIPRAS_LOAD_URI: mongo.getUri(`nipras_load_test_${randomBytes(12).toString("hex")}`) },
      execArgv: [],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
      windowsHide: true
    });
    exited = once(child, "exit");
    const pending = new Map();
    let nextCall = 0;
    child.on("message", (message) => {
      const callback = pending.get(message.id);
      if (!callback) return;
      pending.delete(message.id);
      if (message.ok) callback.resolve(message.value); else callback.reject(new Error(message.error));
    });
    const closePending = (reason) => {
      for (const { reject } of pending.values()) reject(reason);
      pending.clear();
    };
    child.on("exit", () => closePending(new Error("Load API fixture exited")));
    controller.signal.addEventListener("abort", () => closePending(controller.signal.reason), { once: true });

    const call = (action, value) => new Promise((resolve, reject) => {
      controller.signal.throwIfAborted();
      const id = ++nextCall;
      pending.set(id, { resolve, reject });
      child.send({ id, action, value }, (error) => {
        if (error && pending.delete(id)) reject(error);
      });
    });
    const apiOrigin = await call("ready");
    const cancelled = new Promise((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
    });
    return await Promise.race([cancelled, run({
      apiOrigin,
      seedAccounts: (count = 1, withExpiredToken = false) => call("seed", { count, preAuthenticate: false, withExpiredToken }),
      seedAuthenticatedAccounts: (count) => call("seed", { count, preAuthenticate: true }),
      aiStats: () => call("aiStats"),
      benchmarkHash: () => call("benchmarkHash"),
      startMetrics: () => call("startMetrics"),
      startSlowQueries: () => call("startSlowQueries"),
      sampleMetrics: () => call("sampleMetrics"),
      endMetrics: () => call("endMetrics"),
      signal: controller.signal
    })]);
  } finally {
    clearTimeout(timeout);
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
    if (child) {
      if (child.connected) child.disconnect();
      const kill = setTimeout(() => child.kill(), 3000);
      try { await exited; } finally { clearTimeout(kill); }
    }
    await mongo.stop();
  }
}
