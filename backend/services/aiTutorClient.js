import { aiServiceConfig } from "../config/aiService.js";
import { ApiError } from "../errors/ApiError.js";
import { readNdjson } from "../utils/ndjson.js";
import { openQwenTutorStream } from "./qwenTutorClient.js";
import { searchCurriculum } from "./curriculumSearch.js";

const unavailable = () => new ApiError(503, "AI_UNAVAILABLE", "المدرّس الذكي غير متاح الآن. حاول بعد قليل.");

// Local replies follow the same stream contract, without sending unsupported
// questions to a general-purpose model or manufacturing textbook sources.
function localReply(answer, warning) {
  return [
    { type: "meta", model: "nipras" },
    { type: "delta", text: answer },
    { type: "done", answer, found: false, refused: Boolean(warning), warnings: warning ? [warning] : [], checks: null, seconds: 0 }
  ];
}

function commandText(text) {
  return text.toLowerCase().replace(/[\u064b-\u065fـ]/g, "").replace(/[أإآ]/g, "ا")
    .replace(/[؟?!،,.]+/g, " ").replace(/\s+/g, " ").trim();
}

const followUp = /^(?:(?:ممكن|لو سمحت) )?(?:اعط(?:ني|يني) مثال(?:ا)?(?: اخر| ثاني| اضافي)?|مثال(?: اخر| ثاني)?|وضح(?: اكثر| لي)?|اشرح(?:ها|ه)?(?: من جديد| اكثر| مرة ثانية| بطريقه ابسط)?|لماذا|كيف ذلك|عيد الشرح|ما فهمت|مش فاهم|another example|explain again|why)(?: على (?:السبور[ةه]|اللوح))?$/;

// Opens the stream and checks the response BEFORE anything is sent to the
// student, so "the AI service is down" is still a normal JSON 503 and not a
// half-started stream. Returns an async iterator of contract-v1 events.
export async function openTutorStream({ style="", question, history = [], profile, previousLesson, signal, config = aiServiceConfig(), retrieve = searchCurriculum }) {
  if (config.provider === "qwen" || config.provider === "gemini") {
    signal?.throwIfAborted();
    const input = commandText(question);
    if (/^(?:مرحبا|اهلا|السلام عليكم|صباح الخير|مساء الخير|من انت|ماذا تستطيع ان تفعل|hi|hello)(?: يا نبراس)?$/.test(input))
      return localReply("أهلًا بك في نبراس! اسألني عن درس من كتاب الرياضيات، مثل قاعدة السلسلة أو المصفوفات.");
    if (/^(?:كيف (?:افتح|استخدم) (?:السبور[ةه]|اللوح)|كيف اوقف (?:الصوت|صوت المعلم))$/.test(input))
      return localReply("قل أو اكتب «افتح السبورة» لعرض الشرح، و«أغلق السبورة» لإخفائها. اضغط «إيقاف صوت المعلم» لإيقاف القراءة.");
    const continued = /^[123]-[1-7]$/.test(previousLesson) && followUp.test(input);
    const query = continued ? "الدرس " + previousLesson + " " + question : question;
    let passages;
    try {
      passages = await retrieve({ question: query, profile, signal });
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      console.warn("Curriculum lookup unavailable. Check NIPRAS_RAG settings and index integrity.");
      return localReply("تعذّر البحث في كتاب نبراس الآن. حاول مرة أخرى بعد قليل.", "BOOK_RETRIEVAL_UNAVAILABLE");
    }
    if (!passages.length)
      return localReply("لم أجد في دروس نبراس المتاحة لحسابك ما يجيب عن هذا السؤال. اكتب اسم الدرس أو رقمه مع سؤالك.", "NO_BOOK_RETRIEVAL");
    return openQwenTutorStream({ style, question, history: continued ? history.slice(-2) : [], signal, config, passages });
  }
  if (!config.key) throw new ApiError(503, "AI_MISCONFIGURED", "المدرّس الذكي غير مُعدّ على الخادم");
  let response;
  try {
    response = await fetch(`${config.url}/v1/tutor/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Nipras-Service-Key": config.key },
      body: JSON.stringify({ question, history:style?[{role:"user",content:style},...history]:history }),
      signal
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw unavailable();
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw unavailable();
  }
  return readNdjson(response.body);
}
