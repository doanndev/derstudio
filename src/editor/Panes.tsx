import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PointerEvent } from "react";
type Key = "library" | "inspector" | "timeline";
type Sizes = Partial<Record<Key, number>>;
export const usePanes = create<Sizes>()(
  persist(() => ({}), { name: "derstu-pane-sizes" }),
);
const bounds = {
  library: [236, 420],
  inspector: [280, 440],
  timeline: [23, 60],
};
const labels = {
  library: "Độ rộng thư viện",
  inspector: "Độ rộng thuộc tính",
  timeline: "Chiều cao timeline",
};
export function Resize({ pane }: { pane: Key }) {
  const [min, max] = bounds[pane];
  const horizontal = pane === "timeline";
  const value = usePanes((state) => state[pane]);
  const size = (node: HTMLElement) => {
    const el = node.closest(".studio-editor")!.querySelector("." + pane)!;
    return horizontal ? (el.clientHeight * 100) / innerHeight : el.clientWidth;
  };
  const change = (v: number) =>
    usePanes.setState({ [pane]: Math.max(min, Math.min(Math.round(v), max)) });
  function begin(e: PointerEvent<HTMLDivElement>) {
    const node = e.currentTarget;
    if (e.button !== 0) return;
    const { clientX: x, clientY: y } = e,
      base = size(node);
    node.setPointerCapture(e.pointerId);
    node.onpointermove = (ev) =>
      change(
        base +
          (horizontal
            ? ((y - ev.clientY) * 100) / innerHeight
            : (ev.clientX - x) * (pane === "library" ? 1 : -1)),
      );
    node.onlostpointercapture = () => {
      node.onpointermove = null;
    };
  }
  return (
    <div
      className={"resize resize-" + pane}
      role="separator"
      aria-label={labels[pane]}
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={
        value ?? (horizontal ? 36 : pane === "library" ? 300 : 320)
      }
      tabIndex={0}
      title="Kéo để thay đổi kích thước. Nhấp đúp để đặt lại."
      onPointerDown={begin}
      onDoubleClick={() => usePanes.setState({ [pane]: undefined })}
      onKeyDown={(e) => {
        if (e.key === "Enter") usePanes.setState({ [pane]: undefined });
        if (
          !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
        )
          return;
        e.stopPropagation();
        e.preventDefault();
        const step = horizontal ? 2 : pane === "library" ? 12 : -12;
        change(
          size(e.currentTarget) +
            step * (["ArrowRight", "ArrowUp"].includes(e.key) ? 1 : -1),
        );
      }}
    />
  );
}
