import { createServer } from "node:http";
import { cpus, freemem, totalmem } from "node:os";
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { preview } from "vite";
import { withLoadStack } from "./fixture.mjs";

const output = resolve(process.env.NIPRAS_VISUAL_OUTPUT);
const count = Number(process.env.NIPRAS_VISUAL_STUDENTS || 4);
const extended = process.env.NIPRAS_VISUAL_JOURNEYS === "extended";
if (extended && count !== 4) throw Error("Extended mode uses four student windows.");
const autostart = process.env.NIPRAS_VISUAL_MANUAL !== "1";
if (![4, 6, 8].includes(count) || freemem() < (count === 4 ? 4 : 8) * 1024 ** 3) {
  throw Error("Use four, six or eight windows with sufficient available memory.");
}
const html = await readFile(new URL("./visual-dashboard.html", import.meta.url));
const key = randomBytes(20).toString("hex");
const students = Array.from({ length: count }, (_, index) => ({ id: index + 1, state: "waiting", steps: 0, errors: 0 }));
const measurements = [];
let phase = "waiting";
let loggedIn = 0;
let refused = 0;
let hostCpu = 0;
let streak = 0;
const ticks = () => cpus().reduce((sum, cpu) => [sum[0] + cpu.times.idle, sum[1] + Object.values(cpu.times).reduce((a, b) => a + b)], [0, 0]);
let previous = ticks();
const timer = setInterval(() => {
  const current = ticks();
  hostCpu = Math.round(100 * (1 - (current[0] - previous[0]) / Math.max(1, current[1] - previous[1])));
  previous = current;
  streak = hostCpu >= 90 ? streak + 1 : 0;
  if (["running", "paused"].includes(phase) && (freemem() < 3 * 1024 ** 3 || streak >= 5)) phase = "stopping";
}, 1000);
timer.unref();

const panel = createServer(async (req, res) => {
  try {
    if (req.headers.host !== panel.address()?.address + ":" + panel.address()?.port) return res.writeHead(400).end();
    const url = new URL(req.url, "http://127.0.0.1");
    const local = "http://127.0.0.1:" + panel.address().port;
    res.setHeader("Cache-Control", "no-store");
    const json = (value) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(value));
    if (req.method === "GET" && url.pathname === "/") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
    if (req.method === "GET" && url.pathname === "/state") {
      const recent = measurements.filter(({ at }) => Date.now() - at < 5000);
      const latencies = recent.map(({ ms }) => ms).sort((a, b) => a - b);
      return json({ phase, students, loggedIn, refused, rps: recent.length / 5,
        p95: Math.round(latencies[Math.ceil(latencies.length * .95) - 1] || 0),
        cpu: hostCpu, ram: Math.round((1 - freemem() / totalmem()) * 100) });
    }
    if (req.method === "POST" && url.pathname === "/control" && req.headers.origin === local) {
      const command = url.searchParams.get("action");
      if (command === "start" && phase === "waiting" || command === "resume" && phase === "paused") phase = "running";
      if (command === "pause" && phase === "running") phase = "paused";
      if (command === "stop" && !["finished", "stopped"].includes(phase)) phase = "stopping";
      return json({ phase });
    }
    if (req.method === "GET" && /^\/preview\/[1-8]$/.test(url.pathname)) {
      const image = await readFile(join(output, "preview-" + url.pathname.at(-1) + ".jpg")).catch(() => null);
      return image ? res.writeHead(200, { "Content-Type": "image/jpeg" }).end(image) : res.writeHead(404).end();
    }
    if (req.method === "POST" && url.pathname === "/event" && req.headers["x-visual-key"] === key) {
      const data = JSON.parse((await Array.fromAsync(req)).map(String).join(""));
      const student = students[data.id - 1];
      if (!student) return res.writeHead(400).end();
      if (data.request) {
        measurements.push({ at: Date.now(), ms: data.request.ms });
        if (measurements.length > 10000) measurements.splice(0, 5000);
        if (data.request.login) data.request.status === 200 ? loggedIn++ : refused++;
      }
      if (data.error) student.errors++;
      for (const field of ["action", "page", "state", "steps"]) {
        if (Object.hasOwn(data, field)) student[field] = data[field];
      }
      return json({ phase });
    }
    res.writeHead(404).end();
  } catch {
    res.writeHead(400).end();
  }
});
panel.listen(0, "127.0.0.1");
await once(panel, "listening");
const panelOrigin = "http://127.0.0.1:" + panel.address().port;
console.log("Live visual dashboard " + panelOrigin);
await writeFile(join(output, "dashboard.txt"), panelOrigin);
await writeFile(join(output, "run-config.json"), JSON.stringify({
  snapshot: process.env.NIPRAS_SNAPSHOT_SHA256,
  students: count, journeys: extended ? "extended" : "standard",
  screen: process.env.NIPRAS_VISUAL_SCREEN,
  thinkMs: Number(process.env.NIPRAS_VISUAL_THINK_MS || 1800),
  typingMs: Number(process.env.NIPRAS_VISUAL_TYPING_MS || 30),
  slowMo: Number(process.env.NIPRAS_VISUAL_SLOWMO || 160)
}, null, 2));

try {
  const result = await withLoadStack(async ({ apiOrigin, seedAccounts, signal }) => {
    const accounts = await seedAccounts(count, extended || count === 8);
    const frontend = await preview({
      configFile: false, build: { outDir: resolve("dist") },
      preview: { host: "127.0.0.1", port: 0, proxy: { "/api": apiOrigin } }
    });
    try {
      const origin = "http://127.0.0.1:" + frontend.httpServer.address().port;
      const cli = join(process.env.NIPRAS_VISUAL_TOOLS, "node_modules", "@playwright", "test", "cli.js");
      const child = spawn(process.execPath, [cli, "test", "--config", fileURLToPath(new URL("./visual.config.mjs", import.meta.url))], {
        env: { ...process.env, VISUAL_INPUT: JSON.stringify({ accounts, origin, panelOrigin, key }) },
        windowsHide: true, stdio: "inherit"
      });
      const stop = () => child.kill();
      signal.addEventListener("abort", stop, { once: true });
      const launch = setInterval(() => {
        if (phase === "waiting" && autostart && students.every(({ state }) => ["ready", "failed"].includes(state))) phase = "running";
        if (phase === "stopping" && students.every(({ state }) => state === "waiting")) stop();
      }, 300);
      try {
        const [code] = await once(child, "exit");
        return code;
      } finally {
        clearInterval(launch);
        signal.removeEventListener("abort", stop);
      }
    } finally {
      await new Promise((done) => frontend.httpServer.close(done));
    }
  });
  phase = phase === "stopping" ? "stopped" : "finished";
  await writeFile(join(output, "live-summary.json"), JSON.stringify({ phase, students, loggedIn, refused, exitCode: result }, null, 2));
  process.exitCode = result ?? 1;
  console.log("Visual artifacts " + output);
} finally {
  clearInterval(timer);
  panel.closeAllConnections();
  panel.close();
}
