import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { VideoDirector, CLIPS } from "./videoDirector.js";
import poster from "../assets/teacher-video/poster.webp";
import "./videoTeacher.css";

// A realistic video teacher with the same handle as CharacterViewport, so the
// speech bridge, chat and menu drive it unchanged. Short clips that all start
// and end in the same rest pose are dissolved into one another: idle while
// silent, explaining with her hands while the voice plays, pointing and nodding
// on request. The mouth moves as in speech; it is not matched to the words.
// Lesson pages that narrate on their own (the slide lesson's voice) announce it
// with a "nipras:lesson-narration" event ({ detail: { playing } }); she explains
// along with it.
export const NARRATION_EVENT = "nipras:lesson-narration";
export const announceNarration = (playing) => window.dispatchEvent(new CustomEvent(NARRATION_EVENT, { detail: { playing: Boolean(playing) } }));
const FILES = import.meta.glob("../assets/teacher-video/*.mp4", { eager: true, import: "default" });
const SOURCES = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.split("/").pop().replace(".mp4", ""), url]));
const noop = () => {};

const VideoTeacher = forwardRef(function VideoTeacher({ className = "", onReady, onFrame, onError, reducedMotion, label = "المعلمة" }, ref) {
  const root = useRef(null), videos = useRef({}), director = useRef(new VideoDirector()), ready = useRef(false);
  const callbacks = useRef({ onReady, onFrame, onError }), narrating = useRef(false);
  callbacks.current = { onReady, onFrame, onError };

  const controllers = useRef({
    face: {
      setSpeech: (speech) => director.current.setSpeech(Boolean(speech?.playing), performance.now() / 1000),
      getSpeechDiagnostics: () => ({ mode: "video", clip: director.current.clip }),
      setLookTarget: noop, setExpression: noop,
    },
    animation: {
      setState: noop, cancelGestures: noop, greet: noop,
      playGesture: (name) => { if (name === "encourage") director.current.request("nod"); },
      getTeachingSnapshot: () => ({ freeSide: "right" }),
    },
    ik: { clearTargets: noop },
  });

  useImperativeHandle(ref, () => ({
    getControllers: () => controllers.current,
    setCharacter: noop,
    getSnapshot: () => ({ ready: ready.current, kind: "video", clip: director.current.clip }),
    pointAtElement: () => director.current.request("point"),
    hitTest: (x, y) => {
      const r = root.current?.getBoundingClientRect();
      return Boolean(r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
    },
  }), []);

  useEffect(() => {
    const motionOff = reducedMotion ?? window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame, active = "idle", layer = 1;
    const fading = new Map(); // clip -> time (s) when it is fully covered and can stop
    const play = (video) => video?.play()?.catch(() => {}); // muted autoplay; a refusal keeps the poster
    const show = (name, fade, time) => {
      const next = videos.current[name], previous = videos.current[active];
      if (!next) return;
      next.style.transitionDuration = `${fade}s`;
      next.style.zIndex = String(++layer);
      next.currentTime = 0; // every clip starts from the rest pose
      play(next);
      next.classList.add("is-shown");
      fading.delete(name);
      if (previous && previous !== next) fading.set(active, time + fade + 0.05);
      active = name;
    };
    // Stop and hide clips once the new one has fully covered them.
    const settle = (time) => {
      for (const [name, at] of fading) if (time >= at) {
        const video = videos.current[name];
        video?.classList.remove("is-shown"); video?.pause();
        fading.delete(name);
      }
    };
    const narration = (event) => { narrating.current = Boolean(event.detail?.playing); };
    window.addEventListener(NARRATION_EVENT, narration);
    if (motionOff) return () => window.removeEventListener(NARRATION_EVENT, narration); // reduced motion: the still poster only
    play(videos.current.idle);
    const tick = (now) => {
      const time = now / 1000;
      callbacks.current.onFrame?.(1 / 60, time); // the speech bridge reads the audio here
      if (narrating.current) director.current.setSpeech(true, time);
      const video = videos.current[active];
      const remaining = video && Number.isFinite(video.duration) ? video.duration - video.currentTime : Infinity;
      const change = director.current.update(time, { remaining, ended: Boolean(video?.ended) || remaining < 0.05 });
      if (change) show(change.clip, change.fade, time);
      settle(time);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { window.removeEventListener(NARRATION_EVENT, narration); cancelAnimationFrame(frame); Object.values(videos.current).forEach((v) => v?.pause()); };
  }, [reducedMotion]);

  const loaded = () => {
    if (ready.current) return;
    ready.current = true;
    callbacks.current.onReady?.({ kind: "video" });
  };

  return (
    <div ref={root} className={`video-teacher ${className}`} role="img" aria-label={label}>
      <img className="video-teacher-poster" src={poster} alt="" draggable="false" onLoad={loaded}
        onError={() => callbacks.current.onError?.(new Error("teacher poster failed"))} />
      {CLIPS.map((name) => (
        <video key={name} ref={(el) => { videos.current[name] = el; }} data-clip={name}
          className={`video-teacher-clip${name === "idle" ? " is-shown" : ""}`} src={SOURCES[name]}
          muted playsInline preload="auto" disablePictureInPicture aria-hidden="true" />
      ))}
    </div>
  );
});

export default VideoTeacher;
