import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { dueCheckpoint, initialLessonState, lessonReducer } from "./lessonState";

// The YouTube iframe API, loaded once for the whole app.
let apiPromise = null;
function youtubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement("script");
    const complete = () => {
      clearTimeout(timeout);
      script.removeEventListener("error", fail);
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
      script.remove();
    };
    const fail = () => {
      complete();
      reject(new Error("YouTube iframe API unavailable"));
    };
    const ready = () => {
      if (!window.YT?.Player) fail();
      else {
        complete();
        resolve(window.YT);
      }
      previous?.();
    };
    const timeout = setTimeout(fail, 15000);
    window.onYouTubeIframeAPIReady = ready;
    script.src = "https://www.youtube.com/iframe_api";
    script.addEventListener("error", fail, { once: true });
    document.head.appendChild(script);
  }).catch((error) => {
    apiPromise = null;
    throw error;
  });
  return apiPromise;
}

const TICK_MS = 250;

// Watches the time, stops at the next unanswered checkpoint, resumes when the
// student answers. The video is embedded through YouTube's own player - it is
// never downloaded - so the channel keeps its view and its rights.
export function useYouTubeLesson(lesson) {
  const [state, dispatch] = useReducer(lessonReducer, initialLessonState);
  const [failed, setFailed] = useState(false);
  const mount = useRef(null);
  const player = useRef(null);
  const answers = useRef(state.answers);

  answers.current = state.answers;

  const checkpoints = lesson?.checkpoints || [];
  const videoId = lesson?.source?.videoId || "";

  useEffect(() => {
    if (!videoId || !mount.current) return undefined;
    const container = mount.current;
    const target = document.createElement("div");
    let cancelled = false;
    let timer;
    container.appendChild(target);

    youtubeApi().then((YT) => {
      if (cancelled) return;
      player.current = new YT.Player(target, {
        width: "100%",
        height: "100%",
        videoId,
        // fs: 0 hides YouTube's fullscreen button; ours is beside it.
        playerVars: { rel: 0, modestbranding: 1, fs: 0, cc_lang_pref: "ar", hl: "ar", playsinline: 1 },
        events: {
          onReady: ({ target: instance }) => {
            if (cancelled) return;
            clearInterval(timer);
            timer = setInterval(() => {
              if (instance.getPlayerState() !== YT.PlayerState.PLAYING) return;
              const due = dueCheckpoint(checkpoints, instance.getCurrentTime(), answers.current);
              if (!due) return;
              instance.pauseVideo();
              dispatch({ type: "reached", checkpoint: due });
            }, TICK_MS);
          },
          onError: () => { if (!cancelled) setFailed(true); },
          onStateChange: (event) => {
            if (!cancelled && event.data === YT.PlayerState.ENDED) dispatch({ type: "finished" });
          }
        }
      });
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });

    return () => {
      cancelled = true;
      clearInterval(timer);
      player.current?.destroy?.();
      player.current = null;
      container.replaceChildren();
    };
  }, [videoId, checkpoints]);

  const answer = useCallback((checkpoint, choiceId) => {
    dispatch({ type: "answered", checkpoint, choiceId, seconds: player.current?.getCurrentTime?.() || checkpoint.at });
  }, []);

  const resume = useCallback(() => {
    dispatch({ type: "resumed" });
    player.current?.playVideo?.();
  }, []);

  const restart = useCallback(() => {
    dispatch({ type: "restarted" });
    answers.current = initialLessonState.answers;
    player.current?.seekTo?.(0, true);
    player.current?.playVideo?.();
  }, []);

  return { state, mount, failed, answer, resume, restart };
}
