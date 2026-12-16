import React, { useState } from "react";
import { clamp } from "../../engine/derstu/timeline.mjs";

export function Numeric({
  label,
  value,
  min = 0,
  max,
  step = 1,
  set,
  unit = "",
  disabled = false,
}) {
  const [draft, type] = useState(null);
  function finish(e) {
    const n = e.target.valueAsNumber;
    type(null);
    if (Number.isFinite(n) && n !== +value.toFixed(4))
      set(
        +clamp(Math.round((n - min) / step) * step + min, min, max).toFixed(5),
      );
  }
  return (
    <label className="numeric">
      <span>{label}</span>
      <div>
        <input
          disabled={disabled}
          aria-label={label}
          type="number"
          min={min}
          max={max}
          step={step}
          value={draft ?? +value.toFixed(4)}
          onChange={(e) => type(e.target.value)}
          onBlur={finish}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.target.blur();
            if (e.key === "Escape") {
              e.target.value = String(value);
              e.target.blur();
            }
          }}
        />
        <small>{unit}</small>
      </div>
    </label>
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  set,
  unit = "%",
  disabled = false,
}) {
  return (
    <div className="slider-field">
      <Numeric {...{ label, value, min, max, step, set, unit, disabled }} />
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ "--pct": (100 * (value - min)) / (max - min || 1) + "%" }}
        onChange={(e) => set(+e.target.value)}
      />
    </div>
  );
}
export function Control({ field, value, set }) {
  const { type, label, min, max, step = 1, options } = field;
  if (type === "boolean")
    return (
      <label className="check-field">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => set(e.target.checked)}
        />
        {label}
      </label>
    );
  if (type === "number")
    return <Slider {...{ min, max, step, value, set, label }} unit="" />;
  if (type === "select")
    return (
      <label className="field">
        {label}
        <select value={value} onChange={(e) => set(e.target.value)}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </label>
    );
  if (type === "color")
    return (
      <label className="color-field">
        <span>{label}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        <code>{value.toUpperCase()}</code>
      </label>
    );
  return (
    <label className="field">
      {label}
      <input
        type="text"
        value={value}
        maxLength={1000}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Properties({ shot, edits, patch, meta, group }) {
  const groups = new Map();
  for (const c of meta.controls) {
    if (
      meta.layerKeys.includes(c.key) ||
      (c.scene && c.scene !== shot?.id) ||
      (group && c.group !== group)
    )
      continue;
    const key = c.group || "Thuộc tính";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return Array.from(groups, ([name, fields]) => (
    <details className="group" key={name} open={group ? true : undefined}>
      <summary>{name}</summary>
      {fields.map((c) => (
        <Control
          key={c.key}
          field={c}
          value={edits.values[c.key] ?? c.default}
          set={(v) =>
            patch({ values: { ...edits.values, [c.key]: v } }, "prop:" + c.key)
          }
        />
      ))}
      <button
        onClick={() =>
          patch({
            values: Object.fromEntries(
              Object.entries(edits.values).filter(
                ([k]) => !fields.some((c) => c.key === k),
              ),
            ),
          })
        }
      >
        Đặt lại {name}
      </button>
    </details>
  ));
}
