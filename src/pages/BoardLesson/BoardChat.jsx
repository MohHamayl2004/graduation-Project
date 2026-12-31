import { useContext, useEffect, useRef, useState } from "react";
import { MessageCircle, Minus, Play, SendHorizontal, Square } from "lucide-react";
import TeacherAvatar from "../../character-engine/TeacherAvatar";
import { useTutorChat } from "../../hooks/useTutorChat";
import { usePrefs } from "../../settings/provider";
import { VoiceBridge } from "../../voice/bridge";
import AnswerBody from "../AITutor/components/AnswerBody";
import { askAbout, questionOf } from "./boardQuestion.js";
import { useDrag } from "./useDrag";
import "../AITutor/tutor.css";
import "./boardChat.css";

const quick = ["ما فهمت هالنقطة، اشرحها بطريقة ثانية", "أعطيني مثال ثاني", "ليش عملنا هالخطوة؟"];

function Face({ busy }) {
  const { p } = usePrefs();
  const [failed, fail] = useState(false);
  return <span className="bc-face">{failed || !p.animation || p.saveData ? <MessageCircle size={26} />
    : <TeacherAvatar state={busy ? "thinking" : "idle"} framing="portrait" label="نبراس" paused={!busy} sleepWhenPaused onError={() => fail(true)} />}</span>;
}

// The helper beside the board: a small round face the student can move out of the way. Opening it
// stops the teacher, and the tutor is told which sentence the student stopped at.
// The invitation shows by itself when `after` changes, and while the mouse is on the helper;
// it goes five seconds later.
function useTip(after) {
  const [shown, show] = useState(true);
  const timer = useRef(null);
  const over = useRef(false);
  const leave = () => { over.current = false; clearTimeout(timer.current); timer.current = setTimeout(() => show(false), 5000); };
  const enter = () => { over.current = true; clearTimeout(timer.current); show(true); };
  useEffect(() => { show(true); if (!over.current) leave(); }, [after]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { shown, leave, props: { onPointerEnter: enter, onPointerLeave: leave, onFocus: enter, onBlur: leave } };
}

export default function BoardChat({ title, slides }) {
  const bridge = useContext(VoiceBridge);
  const { state, send, stop } = useTutorChat({ autoOpen: false, title: "سبورة " + title });
  const [opened, setOpened] = useState(null); // where the lesson stopped when the chat opened
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const feed = useRef(null);
  const field = useRef(null);
  const drag = useDrag("nipras.board-helper");
  const tip = useTip(slides);
  const busy = sending || state.phase === "streaming";

  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight; }, [state.messages, opened]);
  useEffect(() => { if (opened && window.matchMedia("(pointer: fine)").matches) field.current?.focus(); }, [opened]);

  function open() {
    tip.leave();
    const board = bridge?.board;
    setOpened({ playing: Boolean(board?.playing), heading: board?.context.heading });
    board?.pause();
  }
  function close() {
    if (opened.playing) bridge?.board?.run("resume"); else bridge?.board?.release();
    setOpened(null);
  }
  async function ask(question) {
    if (busy || !question.trim()) return;
    setSending(true);
    setText("");
    try { await send(askAbout(question.trim(), title, bridge?.board?.context)); } finally { setSending(false); }
  }

  if (!opened) return <button type="button" className="bc-helper" {...drag.props} {...tip.props} onClick={() => drag.moved() || open()} title="اسحبني لأي مكان" aria-label="اسأل نبراس عن هاي النقطة">
    <Face /><span className={"bc-tip" + (drag.right ? " is-right" : "") + (tip.shown ? "" : " is-hidden")}>اسألني عن هاي النقطة</span></button>;

  return <aside className="bc-panel" dir="rtl" aria-label="اسأل نبراس" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
    <header><Face busy={busy} /><div><strong>اسأل نبراس</strong><small role="status">{busy ? "بفكّر…" : "معلّمك الذكي"}</small></div>
      <button type="button" className="bc-icon" onClick={close} aria-label="سكّر الشات"><Minus size={20} /></button></header>
    <div className="bc-feed" ref={feed} role="log">
      <div className="bc-message">أهلًا! شو اللي مش واضح{opened.heading ? <> بـ«{opened.heading}»</> : null}؟</div>
      {state.messages.map((m) => m.role === "user" ? <div key={m.id} className="bc-message is-mine">{questionOf(m.content)}</div>
        : <div key={m.id} className="bc-message">{m.content ? <AnswerBody text={m.content} /> : !m.errorMessage && <span className="bc-dots" aria-label="بفكّر"><i /><i /><i /></span>}
          {m.errorMessage && <p role="alert">{m.errorMessage}</p>}</div>)}
      {state.error && <p role="alert">{state.error}</p>}
      {!state.messages.length && <div className="bc-quick">{quick.map((q) => <button type="button" key={q} disabled={busy} onClick={() => ask(q)}>{q}</button>)}</div>}
    </div>
    <form onSubmit={(e) => { e.preventDefault(); ask(text); }}>
      <input ref={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={600} placeholder="اكتب سؤالك…" aria-label="سؤالك لنبراس" />
      {busy ? <button type="button" onClick={stop} aria-label="أوقف الجواب"><Square size={18} /></button>
        : <button disabled={!text.trim()} aria-label="إرسال"><SendHorizontal size={20} className="bc-send" /></button>}
    </form>
    <button type="button" className="bc-resume" onClick={close}><Play size={17} fill="currentColor" />{opened.playing ? "كمّل الشرح" : "ارجع للسبورة"}</button>
  </aside>;
}
