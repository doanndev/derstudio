import { useState, useRef, useEffect } from "react";

const snapshot = ({ edits, selected }) => ({ edits, selected });
export function useHistory(initial, selection) {
  const [state, set] = useState({
    edits: initial,
    selected: selection,
    past: [],
    future: [],
  });
  const { edits, past, future, selected } = state;
  const [saved, markSaved] = useState(initial);
  const choose = (value) => set((s) => ({ ...s, selected: value }));
  const commit = (next, group) => {
    const at = performance.now();
    set((s) => {
      const value = typeof next === "function" ? next(s.edits) : next;
      if (value === s.edits) return s;
      const merge =
        group &&
        s.group === group &&
        (typeof group === "symbol" || at - s.at < 650);
      return {
        edits: value,
        selected: s.selected,
        past: merge ? s.past : [...s.past.slice(-99), snapshot(s)],
        future: [],
        group,
        at,
      };
    });
  };
  const undo = () =>
    set((s) =>
      s.past.length
        ? {
            past: s.past.slice(0, -1),
            future: [snapshot(s), ...s.future],
            ...s.past.at(-1),
          }
        : s,
    );
  const redo = () =>
    set((s) =>
      s.future.length
        ? {
            past: [...s.past, snapshot(s)],
            future: s.future.slice(1),
            ...s.future[0],
          }
        : s,
    );
  useEffect(() => {
    if (edits === saved) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edits, saved]);
  return {
    edits,
    commit,
    selected,
    choose,
    undo,
    redo,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    markSaved,
    dirty: edits !== saved,
  };
}

// Keep one pointer transaction even when a clip crosses a scroll boundary.
export function gesture(e, move, done = () => {}) {
  e.preventDefault();
  e.stopPropagation();
  const x = e.clientX,
    y = e.clientY,
    pid = e.pointerId;
  const target = e.currentTarget;
  target.setPointerCapture?.(pid);
  function update(event) {
    if (event.pointerId === pid)
      move(event.clientX - x, event.clientY - y, event);
  }
  function release(event) {
    if (event.pointerId !== pid) return;
    window.removeEventListener("pointermove", update);
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", release);
    done(event.type === "pointercancel");
  }
  window.addEventListener("pointermove", update);
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
}

export const pad = (n) => String(n).padStart(2, "0");
export function time(f, fps, short = false) {
  const minutes = pad(Math.floor(f / (fps * 60))),
    seconds = pad(Math.floor(f / fps) % 60);
  return (
    minutes +
    ":" +
    seconds +
    (short ? "" : ":" + String(f % fps).padStart(fps > 100 ? 3 : 2, "0"))
  );
}
export const roles = {
  music: "Nhạc nền",
  voice: "Lời thoại",
  sfx: "Hiệu ứng",
  ambience: "Môi trường",
  mix: "Bản phối",
  video: "Tiếng video",
  audio: "Âm thanh",
};
