import React from "react";
const paths = {
  add: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  eye: "M2 12c4-9 16-9 20 0-4 9-16 9-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  blind:
    "m3 3 18 18M6 6c-2 2-3 3-4 6 3 6 9 8 14 5M9 5c5-1 10 1 13 7l-2 3M10 10a3 3 0 0 0 4 4",
  volume: "M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q6 7 0 14",
  mute: "M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m-6 0 6-6",
  music:
    "M9 18V6l11-3v12M9 9l11-3M9 18a3.4 2.7 0 1 1-6.8 0 3.4 2.7 0 1 1 6.8 0M20 15a3.4 2.7 0 1 1-6.8 0 3.4 2.7 0 1 1 6.8 0",
  wave: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  folder: "M2 7V5h7l3 3h10v11H2V7ZM2 10h20",
  image:
    "M3 4h18v16H3ZM3 17l6-6 9 9M13 15l3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  film: "M3 4h18v16H3ZM3 8h18M3 16h18M7 4v4m5-4v4m5-4v4M7 16v4m5-4v4m5-4v4",
  layers: "m2 8 10-5 10 5-10 5-10-5Zm0 4 10 5 10-5M2 16l10 5 10-5",
  text: "M5 8V5h14v3m-7-3v14m-4 0h8",
  captions: "M2 5h20v14H2ZM10 10a2.6 2.6 0 1 0 0 4m8-4a2.6 2.6 0 1 0 0 4",
  play: "M7 4v16l13-8Z",
  pause: "M6 4h4v16H6Zm8 0h4v16h-4Z",
  back: "M5 5v14M19 5l-10 7 10 7Z",
  next: "M19 5v14M5 5l10 7-10 7Z",
  undo: "M9 5 3 11l6 6M3 11h11q7 0 7 8",
  redo: "m15 5 6 6-6 6m6-6H10q-7 0-7 8",
  cut: "M9 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 9l12 10M9 16 21 5",
  duplicate: "M9 9h12v12H9ZM15 6V3H3v12h3",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  save: "M12 3v11m-4-4 4 4 4-4M4 14v6h16v-6",
  export: "M12 16V3M7 8l5-5 5 5M4 14v6h16v-6",
  snap: "M4 4v9a8 8 0 0 0 16 0V4h-5v9a3 3 0 1 1-6 0V4ZM4 9h5M15 9h5",
  right: "M5 12h14l-6-6m6 6-6 6",
  left: "M19 12H5l6-6m-6 6 6 6",
  up: "M12 20V4L5 11m7-7 7 7",
  down: "M12 4v16l-7-7m7 7 7-7",
  sliders:
    "M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4h4v4H9ZM14 10h4v4h-4ZM6 16h4v4H6Z",
  expand: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
  shrink: "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
  range: "M7 4H4v16h3M17 4h3v16h-3M10 8l6 4-6 4Z",
  check: "m4 12 5 5L20 6",
};
export function Icon({ name, size = 17 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "play" || name === "pause" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Tool({ icon, label, children, className = "", ...props }) {
  return (
    <button
      type="button"
      className={"tool " + className}
      title={label}
      aria-label={label}
      {...props}
    >
      <Icon name={icon} />
      {children}
    </button>
  );
}
