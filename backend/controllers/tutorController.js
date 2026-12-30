import {readPrefs} from "../services/preferences.js";
import mongoose from "mongoose";
import { aiServiceConfig } from "../config/aiService.js";
import { ApiError } from "../errors/ApiError.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { openTutorStream } from "../services/aiTutorClient.js";
import { getStudyInsights, INSIGHT_MODEL, isStudyQuestion } from "../services/studyInsights.js";
import * as chatStore from "../services/tutorChatService.js";
import { chatDto, chatSummaryDto } from "../services/tutorChatService.js";
import { relayTutorStream } from "../services/tutorRelay.js";
import { createTutorImage, imageEnabled, rasterType } from "../services/tutorImage.js";
import { validateBoard } from "../services/tutorBoard.js";
import { tutorPrompt } from "../services/focusedStudy.js";
import { validateChatInput, validateMessageInput } from "../validation/tutorValidation.js";

const TIMEOUT = { code: "AI_TIMEOUT", message: "استغرق الجواب وقتاً أطول من المسموح. حاول مرة ثانية." };
const INTERRUPTED = { code: "AI_INTERRUPTED", message: "انقطع الجواب قبل أن يكتمل. حاول مرة ثانية." };

// Built from its dependencies so the whole request - validation, ownership,
// streaming, what gets saved - is testable without MongoDB or a model.
export function createTutorHandlers({ chats = chatStore, openStream = openTutorStream, config = aiServiceConfig, illustrate = createTutorImage(), insights = getStudyInsights } = {}) {
  // One answer in flight per student. The model answers one question at a
  // time anyway; a second tab or a double click should not queue another.
  // In-process on purpose: one API process today. Move to a shared store if
  // the API is ever scaled out.
  const inFlight = new Set();

  const image = asyncHandler(async (req, res) => {
    const chat = await chats.findOwnChat(req.user._id, req.params.chatId);
    const message = chat.messages.find(m => String(m._id) === req.params.messageId);
    const scene = message?.role === "assistant" && message.status === "complete" && validateBoard(message.board)?.scene;
    if (!scene) throw new ApiError(404, "NO_ILLUSTRATION", "لا توجد صورة لهذا الشرح.");
    const { bytes, mime } = await illustrate({ owner: String(req.user._id), id: req.params.messageId, scene });
    res.set("Cache-Control", "private, no-store").type(mime).send(bytes);
  });

  const createChat = asyncHandler(async (req, res) => res.status(201).json({ chat: chatDto(await chats.createChat(req.user._id, validateChatInput(req.body))) }));

  const saveBoard = asyncHandler(async (req, res) => {
    const owner = req.user._id;
    const chat = await chats.findOwnChat(owner, req.params.chatId);
    const index = chat.messages.findIndex(m => String(m._id) === req.params.messageId);
    const answer = chat.messages[index], question = chat.messages[index - 1];
    if (question?.role !== "user" || answer?.role !== "assistant" || answer.status !== "complete" || !answer.content)
      throw new ApiError(404, "BOARD_NOT_FOUND", "لم يكتمل الشرح بعد.");
    if (answer.boardSnapshot) return res.json({ chatId: String(chat._id) });
    const board = validateBoard(answer.board);
    const boardImage = Buffer.isBuffer(req.body) && req.body.length ? req.body : null;
    if (boardImage && (!board?.scene || !rasterType(boardImage)))
      throw new ApiError(400, "INVALID_BOARD_IMAGE", "تعذّر حفظ الصورة.");
    const saved = await chats.saveBoard(owner, answer._id, {
      title: question.content.trim().slice(0, 60),
      messages: [
        { role: "user", content: question.content, status: "complete" },
        { role: "assistant", content: answer.content, status: "complete", boardSnapshot: true,
          ...(answer.sources?.length && {sources: answer.sources}),
          ...(board && { board }), ...(boardImage && { boardImage }) },
      ],
    });
    res.json({ chatId: String(saved._id) });
  });

  const listChats = asyncHandler(async (req, res) => res.json({ chats: (await chats.listChats(req.user._id)).map(chatSummaryDto) }));

  const getChat = asyncHandler(async (req, res) => res.json({ chat: chatDto(await chats.findOwnChat(req.user._id, req.params.chatId)) }));

  const deleteChat = asyncHandler(async (req, res) => {
    await chats.deleteChat(req.user._id, req.params.chatId);
    res.status(204).end();
  });

  const streamMessage = asyncHandler(async (req, res) => {
    const { content } = validateMessageInput(req.body);
    const questionWithContext = await tutorPrompt(req.user, req.body.studyContext, content);
    const ownerId = req.user._id;
    const chat = await chats.findOwnChat(ownerId, req.params.chatId);
    const busyKey = String(ownerId);
    if (inFlight.has(busyKey)) throw new ApiError(409, "TUTOR_BUSY", "انتظر حتى يكتمل الجواب السابق");
    inFlight.add(busyKey);

    const upstream = new AbortController();
    const timer = setTimeout(() => upstream.abort(new ApiError(504, TIMEOUT.code, TIMEOUT.message)), config().timeoutMs);
    const cancelOnClose = () => {
      if (!res.writableEnded) upstream.abort(new Error("client closed"));
    };
    res.once("close", cancelOnClose);
    if (res.destroyed) cancelOnClose();

    try {
      // Personal study reports stay on the authenticated API, including on
      // subsequent turns. Never send grades or study habits to the upstream.
      const messages = chat.messages.filter((message,index) =>
        message.meta?.model !== INSIGHT_MODEL &&
        !(message.role === "user" && chat.messages[index + 1]?.meta?.model === INSIGHT_MODEL));
      const history = chats.historyFor({ messages });
      const last = chat.messages.at(-1);
      const previousLesson = last?.role === "assistant" && last.status === "complete"
        ? last.sources?.find(source => source.via === "faiss")?.lesson : undefined;
      const userMessage = await chats.addUserMessage(chat, content);

      // Opened before any byte is written: if the AI service is down the
      // student gets a normal JSON 503. The question stays saved, with a
      // failed answer beside it, so the chat never shows an unanswered gap.
      let events;
      try {
        upstream.signal.throwIfAborted();
        const profile = { grade: req.user.grade, stream: req.user.stream };
        if (!req.body.studyContext && isStudyQuestion(content)) {
          const answer = await insights(req.user, content);
          upstream.signal.throwIfAborted();
          events = [
            { type: "meta", model: INSIGHT_MODEL },
            { type: "delta", text: answer },
            { type: "done", answer, refused: false },
          ];
        } else {
          const settings=chats===chatStore?await readPrefs(ownerId):{};
          const style=[
            {ar:"أجب بالعربية.",en:"Answer in English."}[settings.replyLanguage],
            {short:"أوجز الإجابة.",long:"اشرح بالتفصيل."}[settings.detail],
            settings.steps&&"اشرح بخطوات.",
            settings.examples&&"يفضّل مثال محلول من المصادر خارج الاختبارات."
          ].filter(Boolean).join(" ");
          events = await openStream({ ...(style?{style}:{}), question: questionWithContext, history, profile, previousLesson, signal: upstream.signal });
        }
      } catch (error) {
        const failure = upstream.signal.aborted ? upstream.signal.reason : error;
        const errorCode = failure.code || (upstream.signal.aborted ? INTERRUPTED.code : "AI_UNAVAILABLE");
        await chats.saveAssistantMessage(ownerId, chat._id, new mongoose.Types.ObjectId(), { status: "failed", content: "", meta: { errorCode } });
        if (res.destroyed) return;
        throw failure;
      }

      res.status(200);
      res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      const write = (event) => {
        if (event.type === "done" && event.board?.scene && imageEnabled()) event = { ...event, imageEnabled: true };
        if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`);
      };
      const messageId = new mongoose.Types.ObjectId();
      // The save button needs a durable source message as soon as done arrives.
      let completed;
      const result = await relayTutorStream({
        events,
        send(event) {
          if (event.type === "done") completed = event;
          else write(event);
        },
        interruption: () => (upstream.signal.reason?.code === TIMEOUT.code ? TIMEOUT : INTERRUPTED),
        ids: { chatId: String(chat._id), messageId: String(messageId), userMessageId: String(userMessage._id) }
      });

      await chats.saveAssistantMessage(ownerId, chat._id, messageId, result);
      if (completed) write(completed);
      if (!res.writableEnded) res.end();
    } finally {
      clearTimeout(timer);
      res.off("close", cancelOnClose);
      inFlight.delete(busyKey);
    }
  });

  return { createChat, listChats, getChat, deleteChat, streamMessage, image, saveBoard };
}
