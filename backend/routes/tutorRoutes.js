import { Router, raw } from "express";
import { createTutorHandlers } from "../controllers/tutorController.js";
import { protect as defaultProtect } from "../middleware/authMiddleware.js";

export function createTutorRouter({ protect = defaultProtect, handlers = createTutorHandlers() } = {}) {
  const router = Router();
  router.use(protect);
  router.get("/chats", handlers.listChats);
  router.post("/chats", handlers.createChat);
  router.get("/chats/:chatId", handlers.getChat);
  router.delete("/chats/:chatId", handlers.deleteChat);
  // Streams contract-v1 NDJSON: docs/contracts/tutor-stream-v1.md
  router.post("/chats/:chatId/messages", handlers.streamMessage);
  router.post("/chats/:chatId/messages/:messageId/image", handlers.image);
  router.post("/chats/:chatId/messages/:messageId/board", raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: "9mb" }), handlers.saveBoard);
  return router;
}

export default createTutorRouter();
