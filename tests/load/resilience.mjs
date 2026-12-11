import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { withLoadStack } from "./fixture.mjs";

const output = ".local/load-testing";
const results = { snapshot: process.env.NIPRAS_SNAPSHOT_SHA256, cases: [] };
await mkdir(output, { recursive: true });

try {
  await withLoadStack(async ({ apiOrigin, seedAuthenticatedAccounts, signal, aiStats, startMetrics, endMetrics }) => {
    const accounts = await seedAuthenticatedAccounts(8);
    async function request(account, path, { data, abort } = {}) {
      return fetch(apiOrigin + path, {
        method: data ? "POST" : "GET", redirect: "error",
        headers: { Authorization: `Bearer ${account.token}`, "Content-Type": "application/json" },
        body: data ? JSON.stringify(data) : undefined,
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000), ...(abort ? [abort.signal] : [])])
      });
    }
    const chats = [];
    for (const account of accounts) {
      const response = await request(account, "/api/tutor/chats", { data: {} });
      assert.equal(response.status, 201);
      chats.push("/api/tutor/chats/" + (await response.json()).chat.id);
    }

    async function probe(name, account, path, status, terminal, abort) {
      const started = performance.now();
      const response = await request(account, path + "/messages", { data: { content: name }, abort });
      const firstMs = performance.now() - started;
      assert.equal(response.status, status);
      let value;
      if (abort) {
        abort.abort();
        value = "client-aborted";
      } else if (response.ok) {
        value = (await response.text()).trim().split("\n").map(JSON.parse).at(-1).type;
      } else {
        value = (await response.json()).code;
      }
      results.cases.push({ name, status, value, firstMs, totalMs: performance.now() - started });
      assert.equal(value, terminal);
    }

    await startMetrics();
    try {
      const owner = accounts[0];
      const path = chats[0];
      const foreign = await request(accounts[1], path);
      assert.equal(foreign.status, 404);
      await foreign.body.cancel();
      results.crossOwner = foreign.status;
      await probe("fixture unavailable", owner, path, 503, "AI_UNAVAILABLE");
      await probe("fixture incomplete", owner, path, 200, "error");
      await probe("fixture timeout", owner, path, 504, "AI_TIMEOUT");
      await probe("fixture cancel", owner, path, 200, "client-aborted", new AbortController());
      for (let attempt = 0; attempt < 40 && (await aiStats()).active; attempt++) await delay(25);
      assert.equal((await aiStats()).active, 0);
      await delay(100);
      await probe("fixture recovery", owner, path, 200, "done");
      await Promise.all(accounts.map((account, index) => probe("fixture slow", account, chats[index], 200, "done")));
      const histories = [];
      for (let index = 0; index < accounts.length; index++) {
        const response = await request(accounts[index], chats[index]);
        assert.equal(response.status, 200);
        const { chat } = await response.json();
        histories.push(chat.messages.map(({ role, status }) => [role, status]));
        assert.equal(chat.messages.length, index === 0 ? 12 : 2);
        assert.equal(chat.messages.at(-1).status, "complete");
      }
      results.histories = histories;
      results.mock = await aiStats();
      assert.equal(results.mock.active, 0);
      assert.ok(results.mock.queued >= 4);
      assert.ok(results.mock.cancelled >= 2);
    } finally {
      results.server = await endMetrics();
    }
  });
} finally {
  await writeFile(output + "/resilience-" + Date.now() + ".json", JSON.stringify(results, null, 2));
}
