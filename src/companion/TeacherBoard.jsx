import {usePrefs} from "../settings/provider";
import { useEffect, useMemo, useRef, useState } from "react";
import { Presentation, RotateCcw, SkipForward, Square, X, PenLine, MessageSquarePlus } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { saveBoardChat } from "../services/tutorService.js";
import MathText from "../pages/AITutor/components/MathText.jsx";
import { mathSegments } from "../pages/AITutor/mathContent.js";
import { sourceLabel } from "../pages/AITutor/chatState.js";
import "./teacherBoard.css";
import BoardPlot from "./BoardPlot.jsx";
import { ConceptScene, LessonImage } from "./ConceptScene.jsx";

function boardText(message) {
  const lines = message.board?.lines;
  if (!lines?.length) return message.content;
  if (lines.some(line => /[\u0621-\u064a]/.test(line))) return lines.join("\n");
  const explanation = message.content?.split(/[.!؟\n]/).find(s => /[\u0621-\u064a]/.test(s));
  return (explanation ? explanation.trim() + "\n" : "") + lines.join("\n");
}

function References({message}) {
  if(!usePrefs().p.sources)return null;
  return message.sources?.map((source,i) => <small key={i} dir="rtl" className="block px-4 py-1 text-center">
    {source.lessonTitle} · {sourceLabel(source)}
  </small>);
}

function boardLines(text) {
  const lines = [[]];
  for (const part of mathSegments(text)) {
    if (part.type === "math") {
      lines.at(-1).push({ value: "$" + part.latex + "$", math: true });
      continue;
    }
    for (const value of part.text.replace(/\*\*/g, "").match(/\n|[^\s]+/g) || []) {
      if (value === "\n") lines.push([]);
      else lines.at(-1).push({ value });
    }
  }
  return lines.filter(line => line.length);
}

// Reveal complete, typeset tokens with a moving mask so fractions and Arabic
// joining forms don't change shape while the pen crosses them.
function Writing({ text, character, finished, board, image }) {
  const paper = useRef(null);
  const lines = useMemo(() => boardLines(text), [text]);
  const { playback, speechClock } = character || {};
  useEffect(() => {
    if (!speechClock) return;
    const surface = paper.current;
    const words = [...surface.querySelectorAll(".board-word")];
    const weights = words.map(word => Math.max(2, Number(word.dataset.weight)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame, index = 0, written = 0, start;
    function draw(progress) {
      surface.style.setProperty("--progress", progress);
      const target = total * progress;
      while (index < words.length && written + weights[index] <= target) {
        words[index].classList.remove("is-writing");
        words[index].style.setProperty("--ink", "100%");
        written += weights[index++];
      }
      const word = words[index];
      if (!word) return;
      if (!word.classList.contains("is-writing")) {
        word.classList.add("is-writing");
        if (word.offsetTop + word.offsetHeight > surface.scrollTop + surface.clientHeight - 24)
          surface.scrollTop = word.offsetTop - surface.clientHeight / 2;
      }
      word.style.setProperty("--ink", ((target - written) / weights[index]) * 100 + "%");
    }
    if (finished || reduced || playback === "ended") {
      draw(1);
      return;
    }
    if (["waiting", "pause", "loading"].includes(playback)) return;
    const synced = playback === "playing";
    const duration = Math.min(65, Math.max(2, total / 14));
    words.forEach(word => {
      word.classList.remove("is-writing");
      word.style.removeProperty("--ink");
    });
    surface.scrollTop = 0;
    function tick(now) {
      start ??= now;
      const clock = synced && speechClock();
      const progress = clock?.durationSeconds > 0
        ? clock.currentTime / clock.durationSeconds
        : (now - start) / (duration * 1000);
      draw(Math.min(1, progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [lines, playback, speechClock, finished]);

  return <div ref={paper} className="teacher-board-paper" tabIndex={0}>
    {["curve", "comparison", "area", "tangent"].includes(board?.kind) && <BoardPlot board={board} />}
    {board && <ConceptScene board={board} />}
    {image}
    {lines.map((line, i) => <p key={i} dir={line.some(token => /[\u0621-\u064a]/.test(token.value)) ? "rtl" : "ltr"} className="teacher-board-line">
      {line.map(({ value, math }, j) => <span key={j}>
        <span className="board-word" dir={/[\u0621-\u064a]/.test(value) ? "rtl" : "ltr"}
          data-weight={Math.min(40, value.length + 1)}>
          <span className={math || /[=^+−√]/.test(value) ? "board-ink equation" : "board-ink"}>
            <MathText text={value} />
          </span>
        </span>{" "}
      </span>)}
    </p>)}
  </div>;
}

function SavedPicture({ message }) {
  return message.boardImage ? <div className="lesson-image">
    <img src={message.boardImage} alt={message.board?.labels?.join("، ") || "رسم توضيحي"} />
  </div> : null;
}

export function SavedBoard({ message }) {
  return <section className="saved-board" dir="rtl" aria-label="السبورة المحفوظة">
    <header><Presentation size={20} /><strong>سبورة الشرح</strong></header>
    <References message={message}/>
    <Writing text={boardText(message)}
      board={message.board} image={<SavedPicture message={message} />} />
  </section>;
}

export default function TeacherBoard({ message, error, character, onClose, onReopen, chatId, token }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [picture, setPicture] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const container = useRef(null);
  async function finish() {
    if (saving || picture === "loading") return;
    setSaving(true);
    setSaveError("");
    try {
      const saved = await saveBoardChat(token, chatId, message.id, picture);
      if (!container.current) return;
      character.interrupt();
      onClose();
      if (params.get("chat") === saved.chatId) onReopen(saved.chatId);
      navigate("/ai-tutor?chat=" + encodeURIComponent(saved.chatId));
    } catch {
      setSaving(false);
      setSaveError("تعذّر حفظ السبورة. حاول مرة أخرى.");
    }
  }
  const [shown, setShown] = useState(null);
  const waiting = message?.status === "streaming";
  const failed = error || ["failed", "interrupted"].includes(message?.status);
  const text = message?.role === "assistant" && !waiting && !failed ? message.content : "";
  const blocked = character.playback === "blocked";
  useEffect(() => {
    const escape = event => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClose]);
  return <section ref={container} dir="rtl" className="teacher-board" aria-label="سبورة الشرح">
    <header>
      <Presentation size={21} /><strong>سبورة الشرح</strong>
      {text && <>
        <button aria-label="عرض الحل كاملاً" title="عرض الحل كاملاً" onClick={() => setShown(message)}><SkipForward size={18} /></button>
        {["playing", "loading"].includes(character.playback) ?
          <button className="board-stop" aria-label="إيقاف صوت المعلم" title="إيقاف صوت المعلم" onClick={character.interrupt}>
            <Square size={16} fill="currentColor" />
          </button> : character.speechEnabled && <button aria-label="إعادة الشرح" title="إعادة الشرح" onClick={() => {
          setShown(null);
          character.playLatest();
        }}><RotateCcw size={18} /></button>}
      </>}
      <button aria-label="إغلاق السبورة" onClick={onClose}><X size={20} /></button>
    </header>
    {text && <References message={message}/>}
    {text ? <Writing key={message.id} text={boardText(message)}
        image={message.boardSnapshot ? <SavedPicture message={message} /> : message.imageEnabled && message.board?.scene &&
          <LessonImage chatId={chatId} message={message} token={token} onImage={setPicture} />}
        board={message.board} character={character} finished={shown === message} />
      : <div className="teacher-board-placeholder" role="status"><PenLine size={28} />
        {failed ? "تعذّر إكمال الشرح. أعد إرسال سؤالك." : waiting ? "أجهّز الشرح…" : "اسألني وسأكتب الشرح هنا."}
      </div>}
    {blocked && text && <button className="board-resume" onClick={character.playLatest}>تشغيل صوت المعلّم</button>}
    {text && message.status === "complete" && !message.boardSnapshot && <footer>
      {saveError && <span role="alert">{saveError}</span>}
      <button type="button" className="board-finish" disabled={saving || picture === "loading"} onClick={finish}>
        <MessageSquarePlus size={18} />{saving ? "جارٍ الحفظ…" : "إنهاء الشرح وحفظه في محادثة جديدة"}
      </button>
    </footer>}
  </section>;
}
