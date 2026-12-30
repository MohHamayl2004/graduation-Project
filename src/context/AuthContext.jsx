import { createContext, useRef, useContext, useEffect, useState } from "react";
import {apiRequest} from "../services/api";
import { getMe } from "../services/authService";
import { loadSession } from "../../shared/sessionRecovery";

const AuthContext = createContext(null);
const emptyAuth = {
  user: null,
  token: null,
  workspaces: [],
  currentWorkspace: null,
  loading: false,
  sessionError: null,
};
const storedToken = () => {
  try {
    return sessionStorage.getItem("nipras.token");
  } catch {
    return null;
  }
};
const saveToken = (token) => {
  try {
    sessionStorage.removeItem("nipras.waved");
    if (token) sessionStorage.setItem("nipras.token", token);
    else sessionStorage.removeItem("nipras.token");
  } catch {
    /* The active in-memory session still works. */
  }
};

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(() => {
    const token = storedToken();
    return { ...emptyAuth, token, loading: Boolean(token) };
  });
  const current = useRef(auth.token);
  useEffect(() => {
    const restore = (event) => {
      if (event.persisted) window.location.reload();
    };
    const hide = (event) => {
      if (event.persisted) document.documentElement.style.visibility = "hidden";
    };
    window.addEventListener("pageshow", restore);
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("pagehide", hide);
    };
  }, []);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const retrySession = () => {
    setAuth((previous) => ({ ...previous, loading: true, sessionError: null }));
    setSessionAttempt((attempt) => attempt + 1);
  };
  const signIn = (response) => {
    if (current.current !== auth.token) return;
    current.current = response.token;
    saveToken(response.token);
    setAuth({
      user: response.user,
      token: response.token,
      workspaces: response.workspaces || [],
      currentWorkspace: response.currentWorkspace || null,
      loading: false,
    });
  };
  const signOut = (revoked = false) => {
    if (current.current !== auth.token) return;
    if(auth.token&&revoked!==true)apiRequest("/settings/logout",{method:"POST",headers:{Authorization:"Bearer "+auth.token},keepalive:true}).catch(()=>{});
    current.current = null;
    saveToken(null);
    setAuth(emptyAuth);
  };
  useEffect(() => {
    if (!auth.token) return undefined;
    let cancelled = false;
    let refreshing = false;
    const controller = new AbortController();
    const token = auth.token;
    const refresh = () => {
      if (refreshing) return;
      refreshing = true;
      return loadSession(getMe, token, { signal: controller.signal })
        .then((response) => {
          if (!cancelled && current.current === token)
            setAuth({
              user: response.user,
              token,
              workspaces: response.workspaces || [],
              currentWorkspace: response.currentWorkspace || null,
              loading: false,
            });
        })
        .catch((error) => {
          if (cancelled || current.current !== token) return;
          if (error.status === 401 || (error.status === 403 && error.code === "ACCOUNT_INACTIVE")) signOut();
          else
            setAuth((previous) => ({
              ...previous,
              loading: false,
              sessionError: "تعذر الاتصال بالخادم لاستعادة جلستك. تأكد من تشغيل المشروع وحاول مرة ثانية.",
            }));
        })
        .finally(() => {
          refreshing = false;
        });
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [auth.token, sessionAttempt]);

  const updateUser = (user) =>
    setAuth((previous) =>
      previous.token === auth.token && user?._id === previous.user?._id ? { ...previous, user } : previous,
    );
  return (
    <AuthContext.Provider value={{ auth, setAuth, signIn, signOut, updateUser, retrySession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
