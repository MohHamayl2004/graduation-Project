import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useTutorChat } from "../hooks/useTutorChat.js";
import { useTutorCharacter } from "../hooks/useTutorCharacter.js";
import { readSettings } from "./companionState.js";
import { matchVoiceCommand } from "./voiceNavigation.js";
import { useVoiceNavigation } from "./useVoiceNavigation.js";
const FloatingTeacher = lazy(() => import("./FloatingTeacher.jsx"));
const Context = createContext(null);
const settingsPrefix = "nipras.companion.settings.v1";
// Pages that play a lesson video, where the floating teacher hides itself.
export const onVideoPage = (pathname = "") => /^\/(interactive|lectures\/videos)(\/|$)/.test(pathname);

export const useTutorCompanion = () => useContext(Context);
export function TutorCompanionProvider({ children }) {
  const { auth } = useAuth(),
    location = useLocation(),
    chat = useTutorChat();
  const storageKey = settingsPrefix + "." + (auth.user?._id || "guest");
  const [settings, setSettings] = useState(() => {
    try {
      return readSettings(localStorage.getItem(storageKey));
    } catch {
      return readSettings(null);
    }
  });
  const character = useTutorCharacter(chat.state, auth?.token, settings);
  const assessmentAnswer = useRef(null);
  const voiceNavigation = useVoiceNavigation({
    matchCommand: matchVoiceCommand,
    auth,
    settings,
    chat,
    character,
    assessmentAnswer,
  });
  const [menuRequest, setMenuRequest] = useState(0);
  const [tutorComposerTop, setTutorComposerTop] = useState(null);
  const eligible =
    Boolean(auth?.user) &&
    /^\/(ai-tutor|dashboard|lectures|lesson|lesson-slides|interactive|math-unit|study-plan|progress|quizzes|analysis)(\/|$)/.test(
      location.pathname,
    );
  const loaded = useRef(false);
  if (eligible) loaded.current = true;
  useEffect(() => {
    try {
      if (auth.user) localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      /* Private mode may deny storage. */
    }
  }, [settings, storageKey]);
  useEffect(() => {
    if (!auth?.token) character.interrupt();
  }, [auth?.token, character.interrupt]);
  useEffect(() => {
    const focus = () => {
      setSettings((s) => ({
        ...s,
        mode: s.mode === "hidden" ? "floating" : s.mode,
      }));
      setMenuRequest((n) => n + 1);
    };
    window.addEventListener("nipras:companion-menu", focus);
    return () => window.removeEventListener("nipras:companion-menu", focus);
  }, []);
  useEffect(() => {
    window.dispatchEvent(new Event("nipras:speech-stop"));
    assessmentAnswer.current = null;
  }, [location.key, location.pathname, location.search, character.interrupt]);
  const reading = /^\/(study-plan|progress|lesson)(\/|$)/.test(location.pathname);
  const [expandedPage, setExpandedPage] = useState(null);
  const [greeted,setGreeted]=useState(false);
  useEffect(()=>{
    if(location.pathname!=="/dashboard"||greeted||!auth.user)return;
    let delay;
    const timer=setInterval(()=>{
      if(character.viewport.current?.getControllers()?.animation){
        clearInterval(timer);
        delay=setTimeout(()=>setGreeted(true),3400);
      }
    },300);
    return ()=>{clearInterval(timer);clearTimeout(delay)};
  },[location.pathname,greeted,character.viewport,auth.user?._id]);
  const folded = (reading || (location.pathname==="/dashboard"&&greeted)) && expandedPage !== location.key;
  const value = {
    assessmentAnswer,
    chat,
    character,
    settings: folded ? {...settings,mode:"hidden"} : settings,
    setSettings: next => { setExpandedPage(location.key); setSettings(next); },
    positionKey: "nipras.companion.position.v1."+auth.user?._id,
    token: auth?.token,
    eligible,
    menuRequest,
    tutorComposerTop: /^\/ai-tutor\/?$/.test(location.pathname) ? tutorComposerTop : null,
    setTutorComposerTop,
    voiceNavigation,
  };
  return (
    <Context.Provider value={value}>
      {children}
      {/* On a lesson video the companion beside the video takes over: the floating teacher steps aside. */}
      {auth?.user && loaded.current && !onVideoPage(location.pathname) && (
        <Suspense fallback={null}>
          <FloatingTeacher companion={value} />
        </Suspense>
      )}
    </Context.Provider>
  );
}
