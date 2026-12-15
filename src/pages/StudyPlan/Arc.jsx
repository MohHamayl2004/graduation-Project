import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import "./arc.css";

const wrap = (x, length) => x - length * Math.floor(x / length + 0.5);

export default function Arc({ items, renderCard, paused = false }) {
  const track = useRef(null);
  const controller = useRef(null);
  const [stopped, setStopped] = useState(false);
  const [reduced, setReduced] = useState(false);
  const count = items.length;
  const identity = JSON.stringify(items.map((item) => item.id));

  useLayoutEffect(() => {
    if (!count) return;
    const el = track.current;
    const slots = [...el.children];
    const buttons = slots.map((slot) => slot.querySelector("button"));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width,
      step,
      cardWidth,
      frame = 0,
      last = 0,
      speed = 0,
      phase = 0;
    let hidden = false,
      hover = false,
      keyboard = false,
      locked = false;
    let drag = null,
      target = null,
      suppressClick = false;

    // Distances are in card spacings. The two copies exchange roles beyond
    // the visible edges so animation never needs a jump back to the first card.
    function paint() {
      const nearest = Math.floor(phase + count / 2);
      slots.forEach((slot, i) => {
        const offset = wrap(phase - i, slots.length);
        const x = offset * step;
        const y = Math.min(84, offset * offset * cardWidth * 0.078);
        const tilt = Math.max(-19, Math.min(19, offset * 7.4));
        slot.style.transform = `translate3d(${x}px,${y}px,0) rotate(${tilt}deg)`;
        // Expose the nearest instance of each subject exactly once to AT.
        const copy = wrap(nearest - i, slots.length);
        const duplicate = copy < 0 || copy >= count;
        if (duplicate !== slot.hasAttribute("aria-hidden")) {
          if (duplicate) slot.setAttribute("aria-hidden", "true");
          else slot.removeAttribute("aria-hidden");
          if (buttons[i]) buttons[i].tabIndex = duplicate ? -1 : 0;
        }
      });
    }
    function measure() {
      width = el.clientWidth;
      cardWidth = slots[0].offsetWidth;
      step = cardWidth + 22;
      paint();
    }
    function running() {
      return (
        count > 1 &&
        !hidden &&
        !document.hidden &&
        !drag &&
        (target !== null || (!locked && !hover && !keyboard && !motion.matches))
      );
    }
    function tick(now) {
      frame = 0;
      if (!running()) return;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      if (target !== null) {
        phase += (target - phase) * (1 - Math.exp(-14 * dt));
        if (Math.abs(target - phase) < 0.001) {
          phase = target;
          target = null;
        }
      } else {
        speed = Math.min(1, speed + dt * 4);
        phase = wrap(phase + (speed * dt * 29) / step, slots.length);
      }
      paint();
      if (running()) frame = requestAnimationFrame(tick);
    }
    function sync() {
      if (running()) {
        if (!frame) {
          last = 0;
          frame = requestAnimationFrame(tick);
        }
      } else {
        cancelAnimationFrame(frame);
        frame = speed = 0;
      }
    }
    function stepBy(direction) {
      target = Math.round(target ?? phase) + direction;
      if (motion.matches) {
        phase = target;
        target = null;
        paint();
      }
      sync();
    }
    function preference() {
      setReduced(motion.matches);
      if (motion.matches) target = null;
      sync();
    }
    function end(event) {
      if (event.pointerId !== drag?.id) return;
      drag = null;
      el.removeAttribute("data-dragging");
      sync();
    }
    controller.current = {
      stepBy,
      lock(value) {
        locked = value;
        sync();
      },
      enter(event) {
        if (event.pointerType === "mouse" && event.target.closest(".study-arc-item")) {
          hover = true;
          target = null;
          sync();
        }
      },
      leave() {
        hover = false;
        sync();
      },
      down(event) {
        if (count === 1 || !event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        target = null;
        drag = { id: event.pointerId, x: event.clientX, phase };
        sync();
      },
      move(event) {
        if (event.pointerId !== drag?.id) return;
        const dx = event.clientX - drag.x;
        if (!suppressClick && Math.abs(dx) < 6) return;
        if (!suppressClick) {
          suppressClick = true;
          el.setPointerCapture(event.pointerId);
          el.dataset.dragging = "true";
        }
        phase = drag.phase + dx / step;
        paint();
      },
      end,
      click(event) {
        if (suppressClick && event.detail) {
          event.preventDefault();
          event.stopPropagation();
          suppressClick = false;
        }
      },
      focus(event) {
        if (!event.target.matches(":focus-visible")) return;
        keyboard = true;
        target = null;
        const i = buttons.indexOf(event.target);
        const distance = wrap(phase - i, slots.length);
        if (i >= 0 && Math.abs(distance) * step + cardWidth / 2 + 18 > width / 2) {
          phase -= distance;
          paint();
        }
        sync();
      },
      blur() {
        keyboard = false;
        sync();
      },
      keys(event) {
        const i = buttons.indexOf(event.target);
        if (i < 0 || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const next = (i + (event.key === "ArrowLeft" ? 1 : -1) + slots.length) % slots.length;
        phase -= wrap(phase - next, slots.length);
        paint();
        buttons[next]?.focus({ preventScroll: true });
      },
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    const visibility = new IntersectionObserver(([entry]) => {
      hidden = !entry.isIntersecting;
      sync();
    });
    visibility.observe(el);
    motion.addEventListener("change", preference);
    document.addEventListener("visibilitychange", sync);
    preference();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      motion.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", sync);
      controller.current = null;
    };
  }, [count, identity]);

  useLayoutEffect(() => {
    controller.current?.lock(paused || stopped);
  }, [paused, stopped, identity]);

  if (!count) return null;
  const cards = count > 1 ? [...items, ...items] : items;
  return (
    <section
      className="study-arc"
      dir="rtl"
      aria-label="مواد الخطة الدراسية"
      aria-roledescription="عارض مواد"
    >
      <div
        className="study-arc-track"
        ref={track}
        style={{ "--arc-count": count }}
        onPointerOver={(e) => controller.current.enter(e)}
        onPointerLeave={() => controller.current.leave()}
        onPointerDown={(e) => controller.current.down(e)}
        onPointerMove={(e) => controller.current.move(e)}
        onPointerUp={(e) => controller.current.end(e)}
        onPointerCancel={(e) => controller.current.end(e)}
        onLostPointerCapture={(e) => controller.current.end(e)}
        onClickCapture={(e) => controller.current.click(e)}
        onDragStart={(e) => e.preventDefault()}
        onFocus={(e) => controller.current.focus(e)}
        onBlur={() => controller.current.blur()}
        onKeyDown={(e) => controller.current.keys(e)}
      >
        {cards.map((item, i) => (
          <div className="study-arc-item" data-subject={item.id} key={i}>
            <div className="study-arc-lift">{renderCard(item)}</div>
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className="study-arc-actions">
          <button type="button" aria-label="المادة السابقة" onClick={() => controller.current.stepBy(-1)}>
            <ChevronRight aria-hidden="true" size={21} />
          </button>
          {!reduced && (
            <button
              type="button"
              aria-label={stopped ? "تشغيل حركة المواد" : "إيقاف حركة المواد"}
              onClick={() => setStopped((value) => !value)}
            >
              {stopped ? <Play aria-hidden="true" size={16} /> : <Pause aria-hidden="true" size={16} />}
            </button>
          )}
          <button type="button" aria-label="المادة التالية" onClick={() => controller.current.stepBy(1)}>
            <ChevronLeft aria-hidden="true" size={21} />
          </button>
        </div>
      )}
    </section>
  );
}
