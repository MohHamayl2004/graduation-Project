// Start in a standalone test process. No project .env, existing server or production database.
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";
import { createApp } from "../backend/app.js";
import User from "../backend/models/User.js";
import { signToken } from "../backend/services/tokenService.js";

const requireTool = createRequire(new URL("../.local/refactor-tools/package.json", import.meta.url));
const cache = new URL("../.local/mongo-cache/", import.meta.url);
const ip = "127.0.0.1";

export async function startStudyFixture() {
  if (User.db.readyState !== 0) throw new Error("Study fixture needs a fresh test process");
  const binary = (await readdir(cache)).find((name) => /^mongod-[\w.-]+-\d+\.\d+\.\d+(?:\.exe)?$/.test(name));
  if (!binary) throw new Error("Install a local mongod binary in .local/mongo-cache for the study fixture");
  const { MongoMemoryServer } = requireTool("mongodb-memory-server");
  const testEnv = { NODE_ENV: "test", JWT_SECRET: randomBytes(32).toString("hex"), JWT_EXPIRES_IN: "1h" };
  const saved = Object.keys(testEnv).map((key) => [key, process.env[key]]);
  Object.assign(process.env, testEnv);
  let mongo, api, vite;
  const close = async () => {
    try {
      await vite?.close();
      if (api?.listening) {
        const stopped = once(api, "close");
        api.close();
        api.closeAllConnections();
        await stopped;
      }
    } finally {
      try {
        await User.db.close();
      } finally {
        for (const [key, value] of saved) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
        await mongo?.stop();
      }
    }
  };
  try {
    mongo = await MongoMemoryServer.create({
      binary: {
        systemBinary: fileURLToPath(new URL(binary, cache)),
        version: binary.match(/\d+\.\d+\.\d+/)[0],
      },
      instance: { ip, dbName: "nipras_study_fixture" },
    });
    await User.db.openUri(mongo.getUri("nipras_study_fixture"));
    const tokens = {};
    for (const [index, label] of ["scientific", "sharia", "hotel", "other"].entries()) {
      const user = await User.create({
        email: label + "@example.invalid",
        niprasId: "NIP-900000" + index,
        fullName: "طالب تجريبي",
        grade: "12",
        city: "القدس",
        language: "ar",
        stream: label === "other" ? "scientific" : label,
        verifiedAt: new Date(),
        passwordHash: randomBytes(32).toString("hex"),
        subscription: {
          tier: "monthly",
          status: "ACTIVE",
          startsAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
      tokens[label] = await signToken(user._id, user.role, user.niprasId);
    }
    api = createApp().listen(0, ip);
    await once(api, "listening");
    const target = "http://" + ip + ":" + api.address().port;
    vite = await createServer({
      root: fileURLToPath(new URL("..", import.meta.url)),
      configFile: false,
      envDir: false,
      plugins: [react()],
      cacheDir: ".local/plan-journey-vite",
      logLevel: "error",
      define: { "import.meta.env.VITE_API_URL": JSON.stringify("/api") },
      server: {
        host: ip,
        port: 0,
        watch: null,
        hmr: false,
        proxy: { "/api": { target, changeOrigin: true }, "/uploads": { target, changeOrigin: true } },
      },
    });
    await vite.listen();
    return { origin: "http://" + ip + ":" + vite.httpServer.address().port, tokens, close };
  } catch (error) {
    await close();
    throw error;
  }
}
