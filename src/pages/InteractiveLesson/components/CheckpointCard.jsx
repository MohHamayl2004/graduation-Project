import { Check, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import MathText from "../../AITutor/components/MathText";
import { feedbackFor, isCorrect } from "../lessonState";
import teacherFace from "../../../assets/teacher-video/poster.webp";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./checkpointCard.css";

// The question the video stops at, asked by the teacher beside the video: a
// speech bubble from her side, choices that come in one by one, and a reaction
// (she nods at a right answer; a wrong one shakes and shows the right one).
// Keys: 1-3 pick a choice, Enter goes on once answered.
const LETTERS = ["أ", "ب", "ج", "د", "هـ"];
export const TEACHER_EVENT = "nipras:lesson-teacher";
const teacher = (gesture) => window.dispatchEvent(new CustomEvent(TEACHER_EVENT, { detail: { gesture } }));

export default function CheckpointCard({ checkpoint, onAnswer, onResume, number = 0, total = 0, answers = {}, checkpoints = [] }) {
  const [picked, setPicked] = useState(null);
  const answered = picked !== null;
  const right = answered && isCorrect(checkpoint, picked);
  const go = useRef(null);
  const choices = checkpoint.choices || [];

  useEffect(() => { teacher("point"); }, [checkpoint.id]); // she turns to the question as it appears

  const choose = (choiceId) => {
    if (answered) return;
    setPicked(choiceId);
    onAnswer(checkpoint, choiceId);
    if (isCorrect(checkpoint, choiceId)) teacher("nod");
  };

  useEffect(() => { if (answered) go.current?.focus(); }, [answered]);
  useEffect(() => {
    const key = (e) => {
      if (answered || e.target.closest?.("input, textarea, [contenteditable=true]")) return;
      const n = Number(e.key);
      if (n >= 1 && n <= choices.length) { e.preventDefault(); choose(choices[n - 1].id); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const dot = (c) => (c.id === checkpoint.id ? "is-now" : answers[c.id] ? (answers[c.id].correct ? "is-right" : "is-done") : "");

  return (
    <div className={`lq-bubble ${answered ? (right ? "is-right" : "is-wrong") : ""}`}
      data-voice-question={checkpoint.question} role="dialog" aria-label="سؤال أثناء الدرس" dir="rtl">
      <header className="lq-head">
        <img src={teacherFace} alt="" className="lq-face" />
        <div className="lq-who">
          <span className="lq-asks">{answered ? (right ? "أحسنت!" : "قرّبت، خلّينا نشوفها سوا") : "المعلّمة بتسأل"}</span>
          {checkpoint.skill && <span className="lq-skill">{checkpoint.skill}</span>}
        </div>
        {total > 0 && (
          <div className="lq-progress">
            <span className="lq-count">سؤال {number} من {total}</span>
            <span className="lq-dots" aria-hidden="true">{checkpoints.map((c) => <i key={c.id} className={dot(c)} />)}</span>
          </div>
        )}
      </header>

      <p className="lq-question"><MathText text={checkpoint.question} /></p>

      <div className={`lq-choices${choices.some((c) => c.text.length > 22) ? " is-long" : ""}`}>
        {choices.map((choice, i) => {
          const chosen = picked === choice.id;
          const state = !answered ? "" : choice.correct ? "is-correct" : chosen ? "is-picked-wrong" : "is-dim";
          return (
            <button key={choice.id} type="button" onClick={() => choose(choice.id)} disabled={answered}
              className={`lq-choice ${state}`} style={{ "--i": i }} aria-keyshortcuts={String(i + 1)}>
              <span className="lq-letter" aria-hidden="true">
                {answered && choice.correct ? <Check size={18} strokeWidth={3} /> : answered && chosen ? <X size={18} strokeWidth={3} /> : LETTERS[i]}
              </span>
              <span className="lq-text"><MathText text={choice.text} /></span>
              {!answered && <kbd className="lq-key" aria-hidden="true">{i + 1}</kbd>}
              {chosen && right && <span className="lq-burst" aria-hidden="true">{Array.from({ length: 12 }, (_, k) => <i key={k} style={{ "--k": k }} />)}</span>}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="lq-after">
          <blockquote className="lq-feedback">
            <img src={teacherFace} alt="" className="lq-face is-small" />
            <p><MathText text={feedbackFor(checkpoint, picked)} /></p>
          </blockquote>
          <div className="lq-actions">
            {checkpoint.source?.lesson && (
              <span className="lq-source">من كتابك: الدرس {checkpoint.source.lesson}{checkpoint.source.pages?.length ? ` · صفحة ${checkpoint.source.pages.join("، ")}` : ""}</span>
            )}
            <button ref={go} type="button" onClick={onResume} className="lq-go">
              كمّل الدرس <Play size={16} fill="currentColor" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
