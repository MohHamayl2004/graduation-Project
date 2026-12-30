import {useMemo} from "react";
import {VoiceBridge,useBridge} from "../voice/bridge";
const Assistant=lazy(()=>import("../voice/Assistant"));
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
import {usePrefs} from "../settings/provider";
import { readSettings } from "./companionState.js";
import { matchVoiceCommand } from "./voiceNavigation.js";
import { useVoiceNavigation } from "./useVoiceNavigation.js";
import { boardRequest } from "./boardRequest.js";
import { TeacherSettings } from "../character-engine/teacherQuality.js";
const TeacherBoard = lazy(() => import("./TeacherBoard.jsx"));
const FloatingTeacher = lazy(() => import("./FloatingTeacher.jsx"));
const Context = createContext(null);
const settingsPrefix = "nipras.companion.settings.v1";
// Pages that play a lesson video, where the floating teacher hides itself.
export const onVideoPage = (pathname = "") => /^\/(interactive|lectures\/videos)(\/|$)/.test(pathname);

export const useTutorCompanion = () => useContext(Context);
export function TutorCompanionProvider({ children }) {
  const { auth } = useAuth(),
    location = useLocation(),
    tutor = useTutorChat();
  const storageKey = settingsPrefix + "." + (auth.user?._id || "guest");
  const [boardOpen, setBoardOpen] = useState(false);
  const latest = tutor.state.messages.at(-1);
  function closeBoard() {
    setBoardOpen(false);
  }
  const {p,focus}=usePrefs();
  const [local,setLocal]=useState(() => {
    try {
      return readSettings(localStorage.getItem(storageKey));
    } catch {
      return readSettings(null);
    }
  });
  const teacher=Object.fromEntries(Object.entries(p).filter(([k])=>k.startsWith("teacher")).map(([k,v])=>[k[7].toLowerCase()+k.slice(8),v]));
  const settings=useMemo(()=>({...local,...teacher,voice:local.temporaryVoice??teacher.voice, motion:p.motion||focus&&p.still?0:teacher.motion,quality:p.saveData?"low":teacher.quality}),[local,p,focus]);
  function setSettings(change){
    setLocal(old=>{
      const next=typeof change==="function"?change(settings):change;
      return {...old,...next,temporaryVoice:next.voice!==settings.voice?next.voice:old.temporaryVoice};
    });
  }
  useEffect(()=>{setLocal(old=>({...old,temporaryVoice:undefined}))},[p.teacherVoice]);
  const character = useTutorCharacter(tutor.state, auth?.token, settings);
  const chat = {
    ...tutor,
    async send(text, options) {
      const request = boardRequest(text);
      if (request === "close") {
        closeBoard();
        return;
      }
      if (request) setBoardOpen(true);
      if (request === "open") {
        if (!["playing", "loading"].includes(character.playback) && tutor.state.phase !== "streaming")
          character.playLatest();
        return;
      }
      const textOnly = /(?:بدون|بلا|لا تفتح|ما بدي)\s+(?:ال)?(?:سبورة|سبوره|لوح|رسم)|نص فقط|text[- ]only|no (?:graph|visual|white ?board)/i.test(text);
      if (textOnly) closeBoard();
      return tutor.send(text, { ...options, board: !textOnly && (boardOpen || request === "ask") });
    },
    openChat(id) { closeBoard(); return tutor.openChat(id); },
    newChat() { closeBoard(); return tutor.newChat(); },
  };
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

  useEffect(() => {
    try {
      if (auth.user) localStorage.setItem(storageKey, JSON.stringify({...settings,wakeWord:undefined,temporaryVoice:undefined}));
    } catch {
      /* Private mode may deny storage. */
    }
  }, [settings, storageKey]);
  useEffect(() => {
    if (!auth?.token) character.interrupt();
  }, [auth?.token, character.interrupt]);
  useEffect(() => {
    const focus = () => {
      setLocal((s) => ({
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
    closeBoard();
    assessmentAnswer.current = null;
  }, [location.key, location.pathname, location.search, character.interrupt]);
  const {bridge,slot}=useBridge();
  const student=auth?.user&&auth.user.role!=="admin"&&(eligible||/^\/(settings|resume|book)(\/|$)/.test(location.pathname));
  const value = {
    boardOpen,
    assessmentAnswer,
    chat,
    character,
    settings,
    setSettings,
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
      <TeacherSettings.Provider value={settings}>
      <VoiceBridge.Provider value={bridge}>{children}</VoiceBridge.Provider>
      {auth?.user && eligible && boardOpen && (
        <Suspense fallback={null}>
          <TeacherBoard key={latest?.id} message={latest} error={chat.state.error} chatId={chat.state.chatId} token={auth.token}
            character={character} onClose={closeBoard} onReopen={tutor.openChat} />
        </Suspense>
      )}
      {student&&!onVideoPage(location.pathname)&&<Suspense fallback={null}>
        <Assistant auth={auth} slot={slot} bridge={bridge} menuRequest={menuRequest}
          legacy={location.pathname==="/ai-tutor"?<FloatingTeacher companion={value}/>:null}/>
      </Suspense>}
      </TeacherSettings.Provider>
    </Context.Provider>
  );
}
