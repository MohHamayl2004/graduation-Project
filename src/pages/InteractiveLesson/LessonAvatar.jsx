import { useEffect, useRef, useState } from "react";
import TeacherAvatar from "../../character-engine/TeacherAvatar.jsx";
import { avatarAction, cueAt } from "./avatarTimeline";
import { TEACHER_EVENT } from "./components/CheckpointCard";

// The teacher beside the lesson video, in the same frame: just her, no text.
// She has no player of her own: she reads the video element's clock, so she
// explains while a sentence is spoken, points when it talks about the screen,
// and rests when the video pauses or ends.
export default function LessonAvatar({ videoRef, cues }) {
  const character = useRef(null);
  const [clock, setClock] = useState({ t: 0, playing: false, ended: false });
  const pointedCue = useRef(-1);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const read = () => setClock({ t: video.currentTime, playing: !video.paused && !video.ended, ended: video.ended });
    const names = ["play", "playing", "pause", "seeked", "ended", "timeupdate"];
    for (const name of names) video.addEventListener(name, read);
    read();
    return () => { for (const name of names) video.removeEventListener(name, read); };
  }, [videoRef]);

  // Point at the video once per sentence that talks about what is on screen.
  const action = avatarAction({ cues, t: clock.t, playing: clock.playing, ended: clock.ended });
  useEffect(() => {
    if (!action.point || !clock.playing || pointedCue.current === action.cue) return;
    pointedCue.current = action.cue;
    character.current?.pointAtElement(videoRef.current, "right");
  }, [action.point, action.cue, clock.playing, videoRef]);
  useEffect(() => { if (clock.ended) pointedCue.current = -1; }, [clock.ended]);

  // A question asks her to turn to it, and a right answer to nod.
  useEffect(() => {
    const react = (e) => {
      if (e.detail?.gesture === "point") character.current?.pointAtElement(videoRef.current, "left");
      if (e.detail?.gesture === "nod") character.current?.getControllers()?.animation.playGesture("encourage");
    };
    window.addEventListener(TEACHER_EVENT, react);
    return () => window.removeEventListener(TEACHER_EVENT, react);
  }, [videoRef]);

  // She talks for the whole of every spoken sentence, on the video's clock.
  const onFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    return {
      playing: !video.paused && !video.ended && !video.seeking && video.readyState >= 3 && cueAt(cues, video.currentTime) >= 0,
      media: video
    };
  };

  return <div className="lesson-avatar" data-playing={clock.playing || undefined}>
    <div className="lesson-avatar-stage">
      <TeacherAvatar ref={character} className="is-embedded" onFrame={onFrame} label="المعلّمة تشرح الدرس" />
    </div>
  </div>;
}
