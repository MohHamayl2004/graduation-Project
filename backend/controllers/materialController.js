import path from "node:path";
import { ApiError } from "../errors/ApiError.js";
import Material from "../models/Material.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { uploadDirectory } from "../middleware/uploadMiddleware.js";

export const uploadMaterial = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "ملف المادة مطلوب" });
  }

  const { title, type } = req.body;

  const material = await Material.create({
    userId: req.user._id,
    title: title?.trim() || req.file.originalname,
    type: type || req.file.mimetype,
    fileUrl: `/uploads/${req.file.filename}`,
    status: "uploaded"
  });

  res.status(201).json({ material });
});

export const getMaterials = asyncHandler(async (req, res) => {
  const materials = await Material.find({ userId: req.user._id }).sort({ uploadedAt: -1 });
  res.json({ materials });
});

export const getMaterialById = asyncHandler(async (req, res) => {
  const material = await Material.findOne({
    _id: req.params.id,
    userId: req.user._id
  });

  if (!material) {
    return res.status(404).json({ message: "المادة المطلوبة غير موجودة" });
  }

  res.json({ material });
});

export function createMaterialDownload({ model = Material, directory = uploadDirectory } = {}) {
  return asyncHandler(async (req, res, next) => {
    const { filename } = req.params;
    const notFound = () => new ApiError(404, "MATERIAL_NOT_FOUND", "المادة المطلوبة غير موجودة");
    if (filename !== path.posix.basename(filename) || filename !== path.win32.basename(filename)) throw notFound();

    const material = await model.exists({ userId: req.user._id, fileUrl: `/uploads/${filename}` });
    if (!material) throw notFound();

    res.download(filename, {
      root: directory,
      dotfiles: "deny",
      headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" }
    }, (error) => {
      if (error) next(error.status === 404 ? notFound() : error);
    });
  });
}
