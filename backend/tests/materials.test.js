import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import request from "supertest";
import { createApp } from "../app.js";
import { createMaterialDownload } from "../controllers/materialController.js";
import { errorHandler } from "../middleware/errorMiddleware.js";
import { createMaterialUpload } from "../middleware/uploadMiddleware.js";

test("the mounted material download route requires authentication", async () => {
  const response = await request(createApp()).get("/uploads/course-notes.pdf");
  assert.equal(response.status, 401);
  assert.equal(response.body.code, "AUTH_INVALID");
});

test("material downloads preserve existing bytes and reject other owners", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "nipras-materials-"));
  const filename = "existing-notes.pdf";
  const bytes = Buffer.from("Synthetic course material");
  try {
    await writeFile(path.join(directory, filename), bytes);
    const app = express();
    const model = {
      exists: async (filter) => filter.userId === "owner" && filter.fileUrl === `/uploads/${filename}`
    };
    app.get("/uploads/:filename", (req, _res, next) => {
      req.user = { _id: req.get("x-test-user") };
      next();
    }, createMaterialDownload({ model, directory }));
    app.use(errorHandler);

    const denied = await request(app).get(`/uploads/${filename}`).set("x-test-user", "other");
    assert.equal(denied.status, 404);
    assert.equal(denied.body.code, "MATERIAL_NOT_FOUND");
    const download = await request(app).get(`/uploads/${filename}`).set("x-test-user", "owner");
    assert.equal(download.status, 200);
    assert.equal(download.headers["x-content-type-options"], "nosniff");
    assert.match(download.headers["content-disposition"], /^attachment;/);
    assert.equal(download.headers["cache-control"], "private, no-store");
    assert.deepEqual(download.body, bytes);
    assert.deepEqual(await readFile(path.join(directory, filename)), bytes);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the first valid material upload creates its directory and stores the original bytes", async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "nipras-upload-"));
  const uploads = path.join(temp, "uploads");
  const bytes = Buffer.from("ملاحظات الدرس");
  try {
    const app = express();
    app.post("/material", createMaterialUpload(uploads).single("file"), (req, res) => {
      res.status(201).json({ filename: req.file.filename });
    });
    app.use(errorHandler);
    const first = await request(app).post("/material").attach("file", bytes, { filename: "notes.txt", contentType: "text/plain" });
    assert.equal(first.status, 201);
    assert.equal(path.extname(first.body.filename), ".txt");
    const second = await request(app).post("/material").attach("file", Buffer.from("New notes"), { filename: "notes.txt", contentType: "text/plain" });
    assert.equal(second.status, 201);
    assert.notEqual(second.body.filename, first.body.filename);
    assert.deepEqual(await readFile(path.join(uploads, first.body.filename)), bytes);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
