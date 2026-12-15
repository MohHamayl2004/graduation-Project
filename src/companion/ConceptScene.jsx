import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ImagePlus } from "lucide-react";
import { API_BASE_URL } from "../services/api.js";
import "./conceptScene.css";

function reveal(index, count) {
  return { "--start": index / count, "--count": count };
}

export function ConceptScene({ board }) {
  const { kind, labels, icons, quantities } = board;
  if (kind === "groups") {
    const [a, b] = quantities;
    return <div className="lesson-groups" dir="ltr" role="img" aria-label={a + " + " + b + " = " + (a+b)}>
      {quantities.map((size, i) => <div className="lesson-set" key={i}>
        {Array.from({ length: size }, (_, j) => {
          const index = j + (i ? a : 0);
          return <span key={j} style={reveal(index, a+b)}>{icons[0]}<small>{index+1}</small></span>;
        })}
      </div>)}
    </div>;
  }
  if (kind === "fraction") {
    const [part, whole] = quantities;
    return <div className="lesson-fraction" role="img" aria-label={part + " من " + whole}>
      {Array.from({ length: whole }, (_, i) => <span key={i}>
        {i < part && <i style={reveal(i, part)} />}
      </span>)}
    </div>;
  }
  if (!labels) return null;
  return <ol className="lesson-steps" dir="rtl">
    {labels.map((label, i) => <li key={i} style={reveal(i, labels.length)}>
      {i > 0 && kind === "process" && <ArrowLeft aria-hidden size={18} />}
      <div><span aria-hidden>{icons[i]}</span>{label}</div>
    </li>)}
  </ol>;
}

export function LessonImage({ chatId, message, token, onImage }) {
  const [image, setImage] = useState("");
  const [status, setStatus] = useState("");
  const pending = useRef(null);
  useEffect(() => () => {
    pending.current?.abort();
    if (image) URL.revokeObjectURL(image);
  }, [image]);

  async function generate() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    onImage("loading");
    setStatus("loading");
    try {
      const path = "/tutor/chats/" + encodeURIComponent(chatId) + "/messages/" + encodeURIComponent(message.id) + "/image";
      const res = await fetch(API_BASE_URL + path, {
        method: "POST", headers: { Authorization: "Bearer " + token }, signal: controller.signal,
      });
      if (res.status === 429) { setStatus("limit"); return; }
      if (!res.ok || !/^image\/(png|jpeg|webp)\b/.test(res.headers.get("content-type"))) throw new Error();
      const blob = await res.blob();
      if (!controller.signal.aborted) {
        setImage(URL.createObjectURL(blob));
        onImage(blob);
      }
    } catch {
      if (!controller.signal.aborted) setStatus("error");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) onImage(current => current === "loading" ? null : current);
    }
  }
  return <div className="lesson-image">
    {image ? <figure>
      <img src={image} alt={message.board.labels.join("، ")} onError={() => { onImage(null); setImage(""); setStatus("error"); }} />
      <figcaption>رسم توضيحي مولّد بالذكاء الاصطناعي</figcaption>
    </figure> : <>
      <button onClick={generate} disabled={status === "loading"}>
        <ImagePlus size={18} />{status === "loading" ? "جارٍ رسم الصورة…" : "إنشاء صورة توضيحية"}
      </button>
      <span role="status">{status === "error" ? "تعذر إنشاء الصورة. يبقى الشرح متاحاً." :
        status === "limit" ? "هناك طلب قيد التنفيذ أو بلغت الحد اليومي." : ""}</span>
    </>}
  </div>;
}
