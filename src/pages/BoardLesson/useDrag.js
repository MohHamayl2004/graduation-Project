import { useEffect, useRef, useState } from "react";

const read = (key) => { try { const at = JSON.parse(localStorage.getItem(key)); return at?.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1 ? at : null; } catch { return null; } };

// Lets a small fixed button be dragged anywhere on the screen. The place is kept as a share of the
// window, so it is still on the screen after a resize or on another device.
export function useDrag(key) {
  const [at, setAt] = useState(() => read(key));
  const [, resized] = useState(0);
  const grab = useRef(null);
  const moved = useRef(false);
  useEffect(() => {
    const update = () => resized((n) => n + 1);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const room = (size) => [Math.max(1, window.innerWidth - size), Math.max(1, window.innerHeight - size)];
  const size = grab.current?.size ?? 64;
  const [w, h] = room(size);
  const end = () => {
    if (moved.current && at) try { localStorage.setItem(key, JSON.stringify(at)); } catch { /* private window */ }
    grab.current = null;
  };
  return {
    right: at ? at.x > 0.5 : false,
    moved: () => moved.current,
    props: {
      style: at ? { left: at.x * w, top: at.y * h, bottom: "auto" } : undefined,
      onPointerDown: (e) => {
        if (e.button) return;
        const box = e.currentTarget.getBoundingClientRect();
        grab.current = { dx: e.clientX - box.left, dy: e.clientY - box.top, x: e.clientX, y: e.clientY, size: box.width };
        moved.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e) => {
        const from = grab.current;
        if (!from || (!moved.current && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6)) return;
        moved.current = true;
        const [rw, rh] = room(from.size), share = (v) => Math.min(1, Math.max(0, v));
        setAt({ x: share((e.clientX - from.dx) / rw), y: share((e.clientY - from.dy) / rh) });
      },
      onPointerUp: end,
      onPointerCancel: end,
      onKeyDown: () => { moved.current = false; },
    },
  };
}
