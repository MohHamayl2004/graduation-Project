import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { withLoadStack } from "./fixture.mjs";

const choices = [
  { width: 320, height: 680 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
];
const output = process.env.NIPRAS_TOUCH_OUTPUT;
const config = fileURLToPath(new URL("./mobile-touch.config.mjs", import.meta.url));
const cli = join(process.env.NIPRAS_VISUAL_TOOLS, "node_modules", "@playwright", "test", "cli.js");
await writeFile(join(output, "run-config.json"), JSON.stringify({
  snapshot: process.env.NIPRAS_SNAPSHOT_SHA256,
  viewports: choices,
  ai: "synthetic tutor fixture",
  input: "Chromium emulated touch",
}, null, 2));

const result = await withLoadStack(async ({ apiOrigin, seedAccounts, signal }) => {
  const accounts = await seedAccounts(choices.length);
  const frontend = await preview({
    configFile: false,
    build: { outDir: resolve("dist") },
    preview: { host: "127.0.0.1", port: 0, proxy: { "/api": apiOrigin } },
  });
  try {
    const origin = "http://127.0.0.1:" + frontend.httpServer.address().port;
    const child = spawn(process.execPath, [cli, "test", "--config", config], {
      env: { ...process.env, NIPRAS_TOUCH_INPUT: JSON.stringify({ accounts, choices, origin }) },
      stdio: "inherit",
      windowsHide: true,
      signal,
    });
    const [code] = await once(child, "exit");
    return code ?? 1;
  } finally {
    frontend.httpServer.closeAllConnections();
    await new Promise(done => frontend.httpServer.close(done));
  }
});
await writeFile(join(output, "status.json"), JSON.stringify({ exitCode: result }));
console.log("Touch artifacts " + output);
process.exitCode = result;
