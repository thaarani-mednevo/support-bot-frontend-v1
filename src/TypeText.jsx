import { useEffect, useRef, useState } from "react";

// Reveals the reply smoothly, frame by frame.
// `duration` (ms) makes the text finish exactly when the voice finishes.
// Without it, `speed` (ms per 3 characters) is used.
export default function TypeText({ text, speed = 30, duration, render, onTick, onDone }) {
  const [length, setLength] = useState(0);
  const callbacks = useRef({});
  callbacks.current = { onTick, onDone };

  useEffect(() => {
    const total = duration ?? Math.max(300, (text.length / 3) * speed);
    const start = performance.now();
    let shown = 0;
    let frame;

    const step = (now) => {
      const progress = Math.min(1, (now - start) / total);
      const next = Math.floor(progress * text.length);
      if (next !== shown) {
        shown = next;
        setLength(next);
        callbacks.current.onTick?.();
      }
      if (progress < 1) frame = requestAnimationFrame(step);
      else callbacks.current.onDone?.();
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [text, speed, duration]);

  const shown = text.slice(0, length);
  return render ? render(shown) : shown;
}