import {useVoiceBoard} from "../../voice/bridge";
import {usePrefs} from "../../settings/provider";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
const ministryUrl=lesson=>"/quizzes?lesson="+encodeURIComponent(lesson);
import MathText from "../Quizzes/MathText";
import { Falling, Growth, NumberLine, Piecewise, Road, Root, Sales, Secant } from "./Figures";
import { boardAt, follow } from "./whiteboardFlow.js";
import "@fontsource/playpen-sans-arabic/arabic-400.css";
import "@fontsource/playpen-sans-arabic/arabic-700.css";
import "@fontsource/playpen-sans-arabic/math-400.css";
import "@fontsource/playpen-sans-arabic/math-700.css";
import "../Quizzes/quizzes.css";
import "./board.css";
import "./whiteboard.css";

const figures = { growth: Growth, numberLine: NumberLine, secant: Secant, falling: Falling, sales: Sales, root: Root, piecewise: Piecewise, road: Road };
const arabic = (n) => String(n).replace(".", ",").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const voiceOf = (lesson, id) => `${import.meta.env.BASE_URL}audio/board-${lesson.code}/${id}.mp3`;

// One clean board at a time, always whole on the screen: the teacher writes each piece as he
// reads it, and stops at each question until the student chooses an answer.
import {rateOfChangePart1} from "../../data/boards/rateOfChangePart1.js";
import part1Timings from "../../data/boards/rateOfChangePart1.timings.json";
import {rateOfChangePart2} from "../../data/boards/rateOfChangePart2.js";
import part2Timings from "../../data/boards/rateOfChangePart2.timings.json";
import {rateOfChangePart3} from "../../data/boards/rateOfChangePart3.js";
import part3Timings from "../../data/boards/rateOfChangePart3.timings.json";
import {rateOfChangePart4} from "../../data/boards/rateOfChangePart4.js";
import part4Timings from "../../data/boards/rateOfChangePart4.timings.json";
const content={
  [rateOfChangePart1.code]:{lesson:rateOfChangePart1,timings:part1Timings},
  [rateOfChangePart2.code]:{lesson:rateOfChangePart2,timings:part2Timings},
  [rateOfChangePart3.code]:{lesson:rateOfChangePart3,timings:part3Timings},
  [rateOfChangePart4.code]:{lesson:rateOfChangePart4,timings:part4Timings},
};
export default function Whiteboard({code,initial,limit,onBeat,onSlide,lead,saved,next}){
  const {lesson,timings}=content[code];
  const recorded=Boolean(timings[lesson.steps[0].id].end); // until its voice is made, a board is read
  const {p}=usePrefs();
  const [first]=useState(initial);

  const [pos, setPos] = useState({ step: first.step, beat: first.beat, wrote: Infinity, wait: true });
  const [voice, setVoice] = useState(recorded);
  const [rate, setRate] = useState(p.rate);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState(false); // the section's last sentence was said
  const [failed, setFailed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [answers, setAnswers] = useState({}); // the first choice at each question
  const [picks, setPicks] = useState([]); // the choices tried since the lesson stopped here
  const audio = useRef(null);
  const now = useRef(pos);
  now.current = pos;
  const step = lesson.steps[pos.step];
  const beat = step.beats[pos.beat];
  const last = pos.beat === step.beats.length - 1;
  const speaks = voice && !failed;
  const src = voiceOf(lesson, step.id);

  const offsets=useMemo(()=>lesson.steps.map((_,i)=>lesson.steps.slice(0,i).reduce((n,s)=>n+s.beats.length,0)),[lesson]);
  const notify=useRef(onBeat);
  notify.current=onBeat;
  const [held,hold]=useState(false);
  const ended=useRef(false);
  const complete=(s,b)=>{
    const index=offsets[s]+b;
    notify.current(index);
    if(index+1===limit){
      audio.current.pause();ended.current=true;setFinished(true);return true;
    }
    return false;
  };

  useEffect(() => {
    const el = audio.current = new Audio();
    el.volume=p.board;if(p.saveData)el.preload="none";
    let frame;
    const tick = () => {
      const { step: s, beat: b, wrote, wait } = now.current;
      const { id, beats } = lesson.steps[s];
      const next = follow(timings[id], beats, b, el.currentTime);
      if(ended.current)return;
      for(let j=b;j<next.beat;j++)if(complete(s,j))return;
      if (next.wait) el.pause();
      if (next.beat !== b || next.wrote !== wrote || next.wait !== wait) setPos(now.current = { step: s, ...next });
    };
    const loop = () => { tick(); if (!el.paused) frame = requestAnimationFrame(loop); };
    el.onplay = () => { hold(false); setPlaying(true); setOver(false); cancelAnimationFrame(frame); loop(); };
    el.onpause = () => setPlaying(false);
    el.ontimeupdate = () => { if (!el.paused) tick(); }; // animation frames stop in a background tab
    el.onended = () => {
      setPlaying(false);setOver(true);
      const {step:s,beat:b}=now.current;
      if(!lesson.steps[s].beats[b].ask)complete(s,b);
    };
    el.onerror = () => { if (el.getAttribute("src")) { setFailed(true); setPlaying(false); setPos((p) => ({ ...p, wrote: Infinity, wait: true })); } };
    return () => { cancelAnimationFrame(frame); el.onplay = el.onpause = el.ontimeupdate = el.onended = el.onerror = null; el.pause(); el.removeAttribute("src"); };
  }, [lesson, timings]);
  useEffect(() => { if (recorded && audio.current.getAttribute("src") !== src) audio.current.src = src; }, [src]); // setting it twice would stop the voice
  useEffect(() => { audio.current.defaultPlaybackRate = audio.current.playbackRate = rate; }, [rate]);

  const go = useCallback((s, b, speak = speaks) => {
    const { id } = lesson.steps[s];
    const el = audio.current;
    setStarted(true); setOver(false); setPicks([]);
    ended.current=false;setFinished(false);
    setPos(now.current = { step: s, beat: b, wrote: speak ? 0 : Infinity, wait: !speak });
    if (!speak) { el.pause(); return; }
    const url = voiceOf(lesson, id);
    if (el.getAttribute("src") !== url) el.src = url;
    el.currentTime = timings[id].starts[b];
    el.play().catch(() => {}); // a real failure reaches onerror
  }, [lesson, speaks, timings]);

  const forward = () => {
    if(ended.current)return;
    if ((ask?picks.length:!speaks) && complete(pos.step,pos.beat))return;
    if (!last) go(pos.step, pos.beat + 1);
    else if (pos.step < lesson.steps.length - 1) go(pos.step + 1, 0);
    else { audio.current.pause(); setFinished(true); }
  };
  const goOn = useRef(forward);
  goOn.current = forward;
  const back = () => (pos.beat ? go(pos.step, pos.beat - 1) : go(pos.step - 1, lesson.steps[pos.step - 1].beats.length - 1));
  const toggle = () => {
    const el = audio.current;
    if (over) go(pos.step, 0);
    else if (el.currentTime === 0) go(pos.step, pos.beat);
    else if (el.paused) el.play().catch(() => {}); else el.pause();
  };
  const { ask } = beat;
  const asking = Boolean(started && !finished && ask && pos.wait);
  const picked = picks.at(-1);
  const solved = asking && picked !== undefined && (ask.reply || picked === ask.answer);
  const pick = (i) => {
    setPicks([...picks, i]);
    const id = `${step.id}-${pos.beat}`;
    if (!ask.reply && !(id in answers)) setAnswers({ ...answers, [id]: i });
  };
  const graded = lesson.steps.flatMap((s) => s.beats.map((b, i) => ({ ask: b.ask, id: `${s.id}-${i}` }))).filter((b) => b.ask && !b.ask.reply);
  const firstTry = graded.filter((b) => answers[b.id] === b.ask.answer).length;
  useEffect(() => { // time to read the reply, then the teacher goes on
    if (!solved||held) return;
    const timer = setTimeout(() => goOn.current(), ask.reply ? 2600 : 1500);
    return () => clearTimeout(timer);
  }, [solved, ask, held]);
  const waits = started && !finished && !ask && (!speaks || (last && over));
  const main = !started ? () => go(first.step,first.beat) : asking ? () => {} : waits ? forward : toggle;
  useEffect(() => {
    const onKey = (e) => { if (e.code === "Space" && !e.repeat && !finished && !e.target.closest?.("button, a, input, select, textarea, [contenteditable]")) { e.preventDefault(); main(); } };
    const root=board.current.closest(".wb-page"); root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  });

  const page = useMemo(() => boardAt(lesson, started ? pos : { step: 0, beat: 0, wrote: 0 }), [lesson, pos, started]);
  useVoiceBoard({page,pos,step,beat,lesson,audio,playing,started,finished,asking,solved,go,main,back,hold});
  // A slide is over at its last sentence, or once the section's last one was said.
  const slideOver = started && !finished && Boolean(last ? over || !speaks || asking : step.beats[pos.beat + 1].page);
  useEffect(() => { if (slideOver) onSlide?.(); }, [slideOver, page.key]);
  const Figure = figures[page.figure];
  const board = useRef(null);
  const sheet = useRef(null);
  useLayoutEffect(() => { // the biggest writing with which this whole board fits, so nobody scrolls
    const fit = () => {
      if(!board.current||!sheet.current)return;
      const view = board.current, el = sheet.current;
      let small = 8, big = Math.min(50, Math.max(22, view.clientWidth / 30));
      for (let i = 0; i < 8; i++) {
        const size = (small + big) / 2;
        el.style.fontSize = `${size}px`;
        if (el.offsetHeight <= view.clientHeight && el.scrollWidth <= el.clientWidth) small = size; else big = size;
      }
      el.style.fontSize = `${small}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(board.current);
    document.fonts.addEventListener("loadingdone", fit); // the handwriting font is wider
    return () => { watch.disconnect(); document.fonts.removeEventListener("loadingdone", fit); };
  }, [page.key]);

  return <div className="bd-page wb-page" dir="rtl">
    <header className="bd-top">
      {lead}
      <div><small>{lesson.unit}</small><h1>{lesson.title}</h1></div>
      {saved}
      <label>السرعة<select value={rate} onChange={(e) => setRate(Number(e.target.value))}>{[0.8, 1, 1.25, 1.5].map((s) => <option key={s} value={s}>×{arabic(s)}</option>)}</select></label>
    </header>
    <nav className="bd-chapters" aria-label="أقسام الدرس">{lesson.steps.map((s, i) => <button type="button" key={s.id} aria-current={i === pos.step ? "step" : undefined} onClick={() => go(i, 0)}>
      <span className="bd-bar"><i style={{ width: `${finished || i < pos.step ? 100 : i > pos.step || !started ? 0 : ((pos.beat + 1) / s.beats.length) * 100}%` }} /></span>{lesson.chapters[s.chapter]}</button>)}</nav>

    <main ref={board} className="wb">
      <svg width="0" height="0" aria-hidden="true"><defs>
        <filter id="wb-rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence baseFrequency=".035" numOctaves="2" seed="4" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="3.4" /></filter>
        <pattern id="wb-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 4h8" stroke="#1d4fb8" strokeWidth="2.6" /></pattern>
        <pattern id="wb-hatch-gain" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><path d="M0 4h8" stroke="#138a4b" strokeWidth="3" /></pattern>
      </defs></svg>
      <div className="wb-sheet" ref={sheet} key={page.key}>
        <h2><span>{page.heading}</span></h2>
        {page.keep.length > 0 && <div className="wb-keep">{page.keep.map((line) => <MathText key={line}>{line}</MathText>)}</div>}
        <div className="wb-body">
          <div className="wb-lines">{page.lines.map((line) => <button type="button" key={line.key} disabled={!line.parts[0].on}
            className={`wb-line is-${line.tone}${line.parts.every((p) => p.on) ? " is-done" : ""}`} title="ارجع لشرح هذا السطر" onClick={() => go(pos.step, line.beat)}>
            {line.parts.map((p, i) => <span key={i} className={`wb-ink${p.on ? " is-on" : ""}`} style={{ "--t": `${Math.min(1.6, 0.3 + p.text.length * 0.05)}s` }}><MathText>{p.text}</MathText></span>)}</button>)}</div>
          {Figure && <div className="wb-figure"><Figure show={started ? page.show : []} /></div>}
        </div>
      </div>
    </main>

    <footer className="wb-bar">{finished ? <>
      <p><strong>وصلت لنهاية العرض. جاوبت صح من أول مرة على {arabic(firstTry)} من {arabic(graded.length)}.</strong> حلّ المثالين كمان مرة بإيدك، وإذا بدك ترجع لأي قسم اكبس اسمه فوق.</p>
      <div><button type="button" className="bd-plain" onClick={() => { setAnswers({}); go(first.step, first.beat); }}>أعد الدرس</button>
        <Link className={next ? "bd-plain" : "bd-main"} to={ministryUrl(lesson.examLesson)}>الأسئلة الوزارية<ArrowLeft size={18} /></Link>
        {next && <button type="button" className="bd-main" onClick={next.open}>{next.label}<ArrowLeft size={18} /></button>}</div>
    </> : asking ? <>
      <p className="wb-ask" aria-live="polite"><strong><MathText>{ask.q}</MathText></strong>
        {picked !== undefined && <span className={solved ? "is-right" : "is-wrong"}><MathText>{ask.reply ?? (solved ? "صح عليك! نكمّل." : `${ask.choices[picked].why} جرّب كمان مرة.`)}</MathText></span>}</p>
      <div className="wb-answers">
        {speaks && <button type="button" className="bd-icon" onClick={() => go(pos.step, pos.beat)} title="اسمع السؤال مرة ثانية" aria-label="اسمع السؤال مرة ثانية"><RotateCcw size={18} /></button>}
        {ask.choices.map((c, i) => <button type="button" key={c.text} disabled={Boolean(solved) || picks.includes(i)} onClick={() => pick(i)}
          className={`wb-choice${!picks.includes(i) ? "" : solved && i === picked ? " is-right" : " is-wrong"}`}><MathText>{c.text}</MathText>{solved && i === picked && <Check size={18} />}</button>)}
        <button type="button" className="bd-icon" onClick={forward} title="تخطّى السؤال" aria-label="تخطّى السؤال وشوف الجواب"><ArrowLeft size={20} /></button>
      </div>
    </> : <>
      <p aria-live={speaks ? "off" : "polite"}>{!started ? "جاهز؟ هات دفترك وقلمك، واكتب مع الأستاذ خطوة بخطوة." : failed && voice ? <><small>الصوت غير متاح. <button onClick={()=>{setFailed(false);audio.current.load();go(pos.step,pos.beat,true)}}>إعادة المحاولة</button></small> {beat.say}</> : (p.captions||!voice||!p.board?beat.say:null)}</p>
      <div>
        <button type="button" className="bd-icon" disabled={failed || !recorded} aria-pressed={speaks} title={!recorded ? "صوت هذا الجزء قريبًا" : speaks ? "اقرأ بدون صوت" : "شغّل الصوت"} aria-label={speaks ? "اقرأ بدون صوت" : "شغّل الصوت"}
          onClick={() => { setVoice(!voice); if (started) go(pos.step, pos.beat, !voice); }}>{speaks ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
        <button type="button" className="bd-icon" disabled={!started || !(pos.step + pos.beat)} onClick={back} aria-label="ارجع جملة"><ArrowRight size={20} /></button>
        {started && speaks && <button type="button" className="wb-play" onClick={toggle} aria-label={playing ? "إيقاف مؤقت" : "تشغيل الشرح"}>{playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}</button>}
        {started && <button type="button" className="bd-icon" onClick={forward} aria-label="الجملة الجاي"><ArrowLeft size={20} /></button>}
        {(!started || waits) && <button type="button" className="bd-main wb-main" autoFocus={!started} onClick={main}>{!started ? <><Play size={20} fill="currentColor" />{first.step||first.beat?"تابع الشرح":"ابدأ الشرح"}</>
          : <>{!last ? "كمّل" : pos.step < lesson.steps.length - 1 ? `القسم الجاي: ${lesson.chapters[lesson.steps[pos.step + 1].chapter]}` : "إنهاء الدرس"}<ArrowLeft size={20} /></>}</button>}
      </div>
    </>}</footer>
  </div>;
}
