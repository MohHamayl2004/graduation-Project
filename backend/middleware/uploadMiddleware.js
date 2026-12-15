import multer from "multer";
import path from "path";
import crypto from "crypto";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const uploadDirectory = path.join(__dirname, "..", "uploads");

const extensionsByMime = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["text/plain", ".txt"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".docx"]
]);

export function createMaterialUpload(directory = uploadDirectory) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      mkdir(directory, { recursive: true }).then(() => cb(null, directory), cb);
    },
    filename: (_req, file, cb) => {
      cb(null, `${Date.now()}-${crypto.randomUUID()}${extensionsByMime.get(file.mimetype)}`);
    }
  });
  const maxFileSizeMb = Number(process.env.MAX_FILE_SIZE_MB || 20);
  return multer({
    storage,
    fileFilter: (_req, file, cb) => cb(null, extensionsByMime.has(file.mimetype)),
    limits: { fileSize: maxFileSizeMb * 1024 * 1024 }
  });
}

export const uploadMaterialFile = createMaterialUpload();
