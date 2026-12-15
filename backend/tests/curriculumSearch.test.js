import test from "node:test";
import assert from "node:assert/strict";
import { createCurriculumSearch } from "../services/curriculumSearch.js";
import { openTutorStream } from "../services/aiTutorClient.js";
import { relayTutorStream } from "../services/tutorRelay.js";

async function ask(question, retrieve, provider = "gemini") {
  // No API credentials. Unsupported questions must never reach a provider.
  const events = await openTutorStream({ question, previousLesson: "1-6", retrieve, config: { provider } });
  return relayTutorStream({ events, send() {} });
}

test("an unrelated question never inherits a citation or invokes a direct model", async () => {
  for (const provider of ["gemini", "qwen"]) {
    let query;
    const reply = await ask("ما عاصمة إيطاليا؟", async ({ question }) => {
      query = question;
      return [];
    }, provider);
    assert.equal(query, "ما عاصمة إيطاليا؟");
    assert.equal(reply.status, "refused");
    assert.deepEqual(reply.sources, []);
    assert.equal(reply.board, undefined);
    assert.deepEqual(reply.meta.warnings, ["NO_BOOK_RETRIEVAL"]);
  }
});

test("follow-ups retrieve the last cited lesson again and fail safely when offline", async () => {
  let query;
  const reply = await ask("أعطني مثالاً آخر", async ({ question }) => {
    query = question;
    throw new Error("offline");
  });
  assert.match(query, /^الدرس 1-6 /);
  assert.equal(reply.status, "refused");
  assert.deepEqual(reply.meta.warnings, ["BOOK_RETRIEVAL_UNAVAILABLE"]);
});

test("known platform controls can be explained without inventing a source", async () => {
  const reply = await ask("كيف أفتح السبورة؟", async () => assert.fail("unexpected search"));
  assert.equal(reply.status, "complete");
  assert.match(reply.content, /افتح السبورة/);
  assert.deepEqual(reply.sources, []);
});

test("skip retrieval for unconfigured or out-of-scope profiles", async () => {
  const question = "اشرح قاعدة السلسلة";
  const search = createCurriculumSearch({ NIPRAS_RAG_INDEX: "unused" });
  for (const profile of [
    undefined,
    { grade: "11", stream: "scientific" },
    { grade: "12", stream: "literary" },
  ]) {
    assert.deepEqual(await search({ question, profile }), []);
  }
  assert.deepEqual(
    await createCurriculumSearch({})({ question, profile: { grade: "12", stream: "scientific" } }),
    [],
  );
});

test(
  "local FAISS finds Arabic lessons and excludes unrelated topics",
  { skip: process.env.NIPRAS_TEST_INDEX !== "1" },
  async (t) => {
    const search = createCurriculumSearch();
    t.after(search.close);
    const profile = { grade: "12", stream: "scientific" };
    for (const [question, lesson] of [
      ["اشرح قاعدة السلسلة", "1-6"],
      ["كيف نضرب المصفوفات؟", "3-2"],
    ]) {
      const rows = await search({ question, profile });
      assert.ok(rows.length && rows.length <= 2);
      assert.ok(rows.every((row) => row.lesson === lesson && row.pages.length && row.text));
    }
    for (const question of ["ما معنى التغير المناخي؟", "ما هي مشتقات النفط؟", "اشتقت لك", "ما سبب تزايد السكان؟"]) {
      assert.deepEqual(await search({ question, profile }), []);
    }
  },
);
