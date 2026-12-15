import { useState, useEffect } from "react";
import { apiRequest } from "../services/api";
import { useAuth } from "../context/AuthContext";
export function useLearning() {
  const { auth } = useAuth();
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const token = auth.token;
  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/learning", { headers: { Authorization: "Bearer " + token }, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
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
    async save(input) {
      const { plan } = await apiRequest("/learning", {
        method: "PUT",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify(input),
      });
      setData((prev) => ({ ...prev, plan }));
    },
  };
}
export const accuracy = (data) => (data.total ? Math.round((data.correct * 100) / data.total) + "٪" : "—");
