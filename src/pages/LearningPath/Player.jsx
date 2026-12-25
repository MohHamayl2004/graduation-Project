import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";

export default function Player({ video, save, pulse, player, label }) {
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [rate, setRate] = useState(1);
  const resume = useRef(video.resume);
  const last = useRef(0);
  const playing = useRef(false);

  function report(el, seek = false) {
    if (!Number.isFinite(el.currentTime) || !el.duration || el.seeking) return;
    last.current = performance.now();
    save({ kind: "video", position: el.currentTime, rate: el.playbackRate, seeking: seek })
      .then(() => setError(""))
      .catch((reason) => setError(reason.message));
    if (!seek && document.hasFocus() && !document.hidden) pulse("video", el.currentTime);
  }
  useEffect(() => {
    const el = player.current;
    function stop() {
      if (document.hidden) el?.pause();
    }
    document.addEventListener("visibilitychange", stop);
    return () => {
      document.removeEventListener("visibilitychange", stop);
      if (el && playing.current) {
        playing.current = false;
        el.pause();
        report(el);
      }
    };
  }, [player,failed]);

  if (failed)
    return (
      <p className="lp-notice" role="alert">
        تعذّر تحميل فيديو الدرس. تفقّد اتصالك وأعد المحاولة، أو راجع الكتاب. <button className="lp-btn" onClick={()=>setFailed(false)}>إعادة المحاولة</button>
      </p>
    );
  const watched = Math.floor(100 * video.watched);
  return (
    <div className="lp-player">
      <video
        ref={player}
        data-testid="path-video"
        aria-label={label}
        preload="metadata"
        controls
        playsInline
        src={video.url}
        onLoadedMetadata={({ currentTarget: el }) => {
          if (resume.current > 0 && resume.current + 1 < el.duration) el.currentTime = resume.current;
        }}
        onPlaying={({ currentTarget: el }) => {
          if (document.hidden) {
            el.pause();
            return;
          }
          if (!playing.current) {
            playing.current = true;
            report(el, true);
            pulse("video", el.currentTime);
          }
        }}
        onTimeUpdate={({ currentTarget: el }) => {
          if (playing.current && !el.paused && !document.hidden && performance.now() - last.current >= 4800)
            report(el);
        }}
        onPause={({ currentTarget: el }) => {
          if (playing.current) report(el);
          playing.current = false;
        }}
        onSeeked={({ currentTarget: el }) => {
          if (playing.current || !el.paused) report(el, true);
        }}
        onRateChange={({ currentTarget: el }) => {
          setRate(el.playbackRate);
          if (playing.current) report(el);
        }}
        onError={() => setFailed(true)}
      >
        {video.captions && <track kind="captions" src={video.captions} srcLang="ar" label="العربية" />}
      </video>
      <div className="lp-player-meta">
        <div>
          <strong>
            {video.completed && <CheckCircle2 size={16} />} شاهدت {watched}٪
          </strong>
          <small>المطلوب {Math.round(100 * video.threshold)}٪ · لا تُحتسب المقاطع المتخطّاة</small>
        </div>
        <label>
          السرعة
          <select
            aria-label="سرعة التشغيل"
            value={rate}
            onChange={(e) => {
              player.current.playbackRate = Number(e.target.value);
            }}
          >
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((v) => (
              <option value={v} key={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <progress value={video.watched} max="1" aria-label="المشاهدة المحتسبة" />
      {error && <p role="alert">تعذّر حفظ موضع المشاهدة. {error}</p>}
    </div>
  );
}
