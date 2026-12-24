import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../services/api";
import { Link } from "react-router-dom";
export default function FinishLesson({ code }) {
  const { auth } = useAuth();
  const [message, setMessage] = useState("");
  async function finish() {
    try {
      await apiRequest("/learning/finish", {
        method: "POST",
        headers: { Authorization: "Bearer " + auth.token },
        body: JSON.stringify({ code }),
      });
      setMessage("✓");window.dispatchEvent(new Event("nipras:plan-change"));
    } catch (e) {
      setMessage(e.message);
    }
  }
  return (
    <div className="text-center text-sm">
      {message === "✓" ? (
        <Link to="/progress">✓ تم الإنجاز · تابع تقدّمك</Link>
      ) : (
        <button className="rounded-xl bg-primary px-4 py-2 text-white" onClick={finish}>
          أنهيت قراءة الدرس
        </button>
      )}
      <span role="status">{message}</span>
    </div>
  );
}
