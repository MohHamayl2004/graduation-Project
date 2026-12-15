import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));

// Keep the embedding model warm and local. The process receives no API keys,
// account identifiers, database credentials, or previous students' chat history.
export function createCurriculumSearch(env = process.env) {
  let worker,
    nextId = 0,
    idle;
  const pending = new Map();
  function stop(child, reason) {
    if (!child || child !== worker) return;
    worker = undefined;
    clearTimeout(idle);
    child.kill();
    for (const job of [...pending.values()]) job.finish(reason);
  }

  function start() {
    const path = (value) => resolve(root, value);
    const child = spawn(
      path(env.NIPRAS_RAG_PYTHON),
      [
        "-I",
        "-B",
        "-u",
        "-X",
        "utf8",
        path("scripts/curriculum_search.py"),
        "serve",
        "--project",
        path(env.NIPRAS_RAG_PROJECT),
        "--model",
        path(env.NIPRAS_RAG_MODEL),
        "--index",
        path(env.NIPRAS_RAG_INDEX),
      ],
      {
        windowsHide: true,
        cwd: root,
        stdio: ["pipe", "pipe", "ignore"],
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
          OMP_NUM_THREADS: "2",
          TOKENIZERS_PARALLELISM: "false",
        },
      },
    );
    worker = child;
    const failed = () => stop(child, new Error("Curriculum worker unavailable"));
    child.once("error", failed);
    child.once("exit", failed);
    child.stdin.on("error", failed);
    createInterface({ input: child.stdout })
      .on("error", failed)
      .on("line", (line) => {
        if (child !== worker) return;
        try {
          const { id, items } = JSON.parse(line);
          if (!Array.isArray(items)) return failed();
          pending.get(id)?.finish(null, items);
        } catch {
          failed();
        }
      });
    return child;
  }

  async function retrieve({ question, profile, signal }) {
    if (
      !env.NIPRAS_RAG_INDEX ||
      profile?.grade !== "12" ||
      !["scientific", "industrial"].includes(profile.stream)
    )
      return [];
    signal?.throwIfAborted();
    if (pending.size >= 16) throw new Error("Curriculum worker busy");
    const child = worker || start();
    clearTimeout(idle);
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const abort = () => finish(signal.reason);
      const timer = setTimeout(() => stop(child, new Error("Curriculum search timeout")), 20000);
      function finish(error, result) {
        pending.delete(id);
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (worker === child && !pending.size) idle = setTimeout(() => stop(child), 180000).unref();
        if (error) reject(error);
        else resolve(result);
      }
      pending.set(id, { finish });
      signal?.addEventListener("abort", abort, { once: true });
      child.stdin.write(JSON.stringify({ id, question }) + "\n");
    });
  }
  retrieve.close = () => stop(worker, new Error("Curriculum worker closed"));
  return retrieve;
}
export const searchCurriculum = createCurriculumSearch();
