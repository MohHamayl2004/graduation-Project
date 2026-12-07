import { useEffect, useState } from "react";
import { Maximize2, Minimize2, Pause, PersonStanding, Play, Volume2, VolumeX } from "lucide-react";

// The lesson player's own controls, in a light bar UNDER the video: nothing
// covers the picture, so the film's captions stay readable. The question stops
// are marked on the timeline.
const SPEEDS = [1, 1.25, 1.5, 0.75];
const clock = (s) => {
  if (!Number.isFinite(s)) return "0:00";
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
};

export default function VideoControls({ videoRef, checkpoints = [], fullscreen, onFullscreen, avatar }) {
  const [view, setView] = useState({ playing: false, t: 0, duration: 0, muted: false, rate: 1 });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const read = () => setView({ playing: !video.paused && !video.ended, t: video.currentTime, duration: video.duration || 0, muted: video.muted, rate: video.playbackRate });
    const names = ["play", "pause", "timeupdate", "durationchange", "loadedmetadata", "volumechange", "ratechange", "ended", "seeked"];
    for (const name of names) video.addEventListener(name, read);
    read();
    return () => { for (const name of names) video.removeEventListener(name, read); };
  }, [videoRef]);

  const video = () => videoRef.current;
  const toggle = () => { const v = video(); if (!v) return; if (v.paused || v.ended) v.play()?.catch(() => {}); else v.pause(); };
  const seek = (e) => { const v = video(); if (v) v.currentTime = Number(e.target.value); };
  const nextSpeed = () => { const v = video(); if (v) v.playbackRate = SPEEDS[(SPEEDS.indexOf(v.playbackRate) + 1) % SPEEDS.length] ?? 1; };
  const share = view.duration ? (view.t / view.duration) * 100 : 0;
  const button = "grid h-10 w-10 shrink-0 place-items-center rounded-lg text-ink hover:bg-primary-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <div className="lesson-controls flex items-center gap-1 border-t border-border bg-surface-raised px-2 py-1.5 text-ink sm:gap-2 sm:px-3" dir="ltr">
      <button type="button" onClick={toggle} className={button} aria-label={view.playing ? "إيقاف مؤقت" : "تشغيل"}>
        {view.playing ? <Pause size={20} /> : <Play size={20} />}
      </button>
      <span className="w-[5.5rem] shrink-0 text-center text-xs tabular-nums text-ink-muted">{clock(view.t)} / {clock(view.duration)}</span>
      <div className="relative flex h-10 min-w-0 flex-1 items-center">
        <input type="range" min="0" max={view.duration || 0} step="0.1" value={view.t} onChange={seek}
          aria-label="مكان الفيديو" aria-valuetext={clock(view.t)}
          className="lesson-seek w-full" style={{ "--played": `${share}%` }} />
        {view.duration > 0 && checkpoints.map((c) => (
          <span key={c.id} className="pointer-events-none absolute top-1/2 h-3 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-warning"
            style={{ left: `${(c.at / view.duration) * 100}%` }} title="سؤال" />
        ))}
      </div>
      <button type="button" onClick={nextSpeed} className={`${button} w-12 text-sm font-bold`} aria-label="سرعة التشغيل">{view.rate}×</button>
      <button type="button" onClick={() => { const v = video(); if (v) v.muted = !v.muted; }} className={button} aria-label={view.muted ? "تشغيل الصوت" : "كتم الصوت"}>
        {view.muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
      </button>
      {avatar && (
        <button type="button" onClick={avatar.toggle} aria-pressed={avatar.on} className={`${button} ${avatar.on ? "text-primary" : ""}`}
          aria-label={avatar.on ? "إخفاء المعلّمة" : "إظهار المعلّمة"} title={avatar.on ? "إخفاء المعلّمة" : "إظهار المعلّمة"}>
          <PersonStanding size={20} />
        </button>
      )}
      <button type="button" onClick={onFullscreen} className={button} aria-label={fullscreen ? "خروج من ملء الشاشة" : "ملء الشاشة"}>
        {fullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
      </button>
    </div>
  );
}
