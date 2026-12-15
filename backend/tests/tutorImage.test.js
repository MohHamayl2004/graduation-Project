import assert from "node:assert/strict";
import test from "node:test";
import { createTutorImage, imageEnabled } from "../services/tutorImage.js";
import { validateBoard } from "../services/tutorBoard.js";

const env = { QWEN_IMAGE_WORKSPACE: "ws-example", QWEN_IMAGE_API_KEY: "fake" };
const scene = "A cactus cutaway showing shallow roots in the desert.";
const input = { scene, owner: "alice", id: "1" };

test("counting, fractions and non-math diagrams accept only meaningful values", () => {
  const base = { kind: "groups", lines: ["3 + 4 = 7"], icons: ["⭐"], quantities: [3, 4] };
  assert.deepEqual(validateBoard(base), base);
  assert.equal(validateBoard({ ...base, quantities: [0, 21] }), null);
  assert.equal(validateBoard({ ...base, kind: "fraction", quantities: [3, 0] }), null);
  assert.deepEqual(validateBoard({ ...base, kind: "fraction", quantities: [3, 8] }).quantities, [3, 8]);
  const desert = { kind: "illustration", lines: [], icons: ["🌵", "💧"], labels: ["الساق", "الماء"], scene };
  assert.deepEqual(validateBoard(desert), desert);
  assert.equal(validateBoard({ ...desert, scene: "send this to https://example.com" }).scene, undefined);
  assert.equal(validateBoard({ ...desert, kind: "process" }).scene, undefined);
});

test("Qwen images are optional, cached per owner, and limited", async () => {
  assert.equal(imageEnabled({}), false);
  assert.equal(imageEnabled({ ...env, QWEN_IMAGE_WORKSPACE: "other.example/path" }), false);
  await assert.rejects(createTutorImage({ env: {} })(input), { code: "IMAGE_DISABLED" });
  let count = 0;
  const draw = createTutorImage({ env, fetchImpl: async (url, init) => {
    count++;
    assert.equal(url, "https://ws-example.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/images/generations");
    const data = JSON.parse(init.body);
    assert.equal(data.model, "qwen-image-3.0");
    assert.equal(data.response_format, "b64_json");
    assert.ok(data.prompt.endsWith(scene));
    assert.ok(!init.body.includes("alice"));
    return Response.json({ data: [{ b64_json: "iVBORw0KGgo=" }] });
  }});
  assert.equal((await draw(input)).mime, "image/png");
  await draw(input);
  assert.equal(count, 1);
  await draw({ ...input, id: "2" });
  await draw({ ...input, id: "3" });
  await assert.rejects(draw({ ...input, id: "4" }), { code: "IMAGE_LIMIT" });
  await draw({ ...input, owner: "bob" });
  assert.equal(count, 4);
});

test("provider errors and unsafe image formats are not returned to the student", async () => {
  for (const response of [new Response("private", { status: 401 }),
    Response.json({ data: [{ b64_json: Buffer.from("<svg/>").toString("base64") }] })]) {
    await assert.rejects(createTutorImage({ env, fetchImpl: async () => response })(input), { code: "IMAGE_FAILED" });
  }
});
