import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";

const client_id = import.meta.env.VITE_GOOGLE_CLIENT_ID;
export default function GoogleAccess({ onProfile }) {
  const node = useRef(null),
    navigate = useNavigate(),
    { signIn } = useAuth();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!client_id) return;
    let active = true;
    async function callback({ credential }) {
      try {
        const result = await apiRequest("/auth/google", {
          method: "POST",
          body: JSON.stringify({ credential }),
        });
        if (!active) return;
        if (result.needsProfile) {
          if (onProfile) onProfile({ ...result, credential });
          else navigate("/signup", { state: { google: true } });
        } else {
          signIn(result);
          navigate("/dashboard", { replace: true });
        }
      } catch (e) {
        if (active) setError(e.message);
      }
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => {
      if (!active) return;
      const id = window.google.accounts.id;
      id.initialize({ client_id, callback });
      id.renderButton(node.current, { locale: "ar", shape: "pill", size: "large" });
    };
    script.onerror = () => setError("تعذر تحميل تسجيل Google");
    document.head.append(script);
    return () => {
      active = false;
      script.remove();
    };
  }, []);
  return client_id ? (
    <div className="my-4">
      <div ref={node} />
      <p role="alert">{error}</p>
    </div>
  ) : null;
}
