import { forwardRef, useEffect, useRef } from "react";
import CharacterViewport from "./CharacterViewport.jsx";
import { lessonMeter } from "./speechMeter.js";
import "./teacherAvatar.css";

export const NARRATION_EVENT = "nipras:lesson-narration";
export const announceNarration = (playing, media = null) =>
  window.dispatchEvent(new CustomEvent(NARRATION_EVENT, { detail: { playing, media } }));

const TeacherAvatar = forwardRef(function TeacherAvatar({ onFrame, className = "", label = "NIPRAS", ...props }, ref) {
  const narration = useRef(null);
  const lessonSpeech = useRef(null);
  const meter = useRef(null);

  useEffect(() => {
    meter.current = lessonMeter();
    const receive = event => { narration.current = event.detail; };
    window.addEventListener(NARRATION_EVENT, receive);
    return () => {
      window.removeEventListener(NARRATION_EVENT, receive);
      meter.current.dispose();
    };
  }, []);

  function frame(delta, time, controllers) {
    const { face, animation } = controllers;
    // TutorIntegration supplies timed visemes or live audio energy first.
    const embedded = onFrame?.(delta, time, controllers);
    const tutorPlaying = face.speech.playing && face.speech !== lessonSpeech.current;
    const lesson = !tutorPlaying && (embedded || narration.current);
    const media = lesson?.media;
    const playing = lesson?.playing && (!media || (!media.paused && !media.ended && !media.seeking));
    const sample = meter.current?.read(playing ? media : null);
    if (playing) {
      const playbackTime = media?.currentTime ?? time;
      // Browser speech synthesis exposes no audio samples.
      const energy = sample?.energy ?? .36 + .23 * Math.sin(playbackTime * 21);
      face.setSpeech({ playing: true, energy, playbackTime });
      lessonSpeech.current = face.speech;
    } else if (face.speech === lessonSpeech.current) {
      face.setSpeech({ playing: false });
      lessonSpeech.current = null;
    }
    animation.speaking = face.speech.playing;
  }

  return <div className={`teacher-avatar ${className}`} role="img" aria-label={label}>
    <CharacterViewport {...props} ref={ref} avatarId="teacher" onFrame={frame} />
  </div>;
});

export default TeacherAvatar;
