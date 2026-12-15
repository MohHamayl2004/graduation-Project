import { useState, useEffect } from "react";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
export function useLearning() {
  const { auth } = useAuth();
  const [response, setResponse] = useState(null),
    [error, setError] = useState("");
  const token = auth.token;
  const data = response?.token === token ? response?.data : null;
  const request = (path, options = {}) =>
    apiRequest("/learning" + path, {
      ...options,
      headers: { Authorization: "Bearer " + token },
    });
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    apiRequest("/learning", { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setResponse({ token, data: result });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [token]);
  return {
    data,
    error,
    user: auth.user,
    placement(subjectId, lessonId, signal) {
      return request("/placement?" + new URLSearchParams({ subjectId, lessonId }), { signal });
    },
    async save(input, path = "") {
      const { plan } = await request(path, {
        method: "PUT",
        body: JSON.stringify(input),
      });
      setResponse((prev) => (prev?.token === token ? { token, data: { ...prev.data, plan } } : prev));
      return plan;
    },
  };
}
export const accuracy = (data) => (data.total ? Math.round((data.correct * 100) / data.total) + "٪" : "—");
