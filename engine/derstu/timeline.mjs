// All time intervals are [start, start + duration). Only export.to is inclusive.
// The same source-time mapping is used by the render worker and the player.
export const endOf = (item) => item.start + item.duration;
export const contains = (item, frame) =>
  item.start <= frame && frame < endOf(item);
export const clamp = (x, min, max) => Math.max(min, Math.min(x, max));
export const uid = (prefix) => prefix + "-" + crypto.randomUUID().slice(0, 12);
export const sequence = (list) => [...list].sort((a, b) => a.start - b.start);

export function clipsFor(meta, edits) {
  if (edits.clips) return edits.clips;
  let start = 0;
  return edits.order.map((id, i) => {
    const src = meta.shots.findIndex((s) => s.id === id);
    const duration = edits.lengths[src];
    const clip = {
      id: "clip-" + i,
      sourceId: id,
      start,
      duration,
      offset: 0,
      span: duration,
      hidden: false,
      ...edits.looks[src],
    };
    start += duration;
    return clip;
  });
}
export function sceneAt(meta, clip, frame) {
  const source = meta.shots.findIndex((s) => s.id === clip.sourceId);
  const original = meta.shots[source];
  const local = frame - clip.start + clip.offset;
  return {
    source,
    local,
    from: clip.start - clip.offset - (meta.v4 ? original.start : 0),
    scene: {
      ...original,
      start: clip.start - clip.offset,
      duration: clip.span,
    },
  };
}
export function audioRole(a, track) {
  if (track?.role) return track.role;
  if (a.role) return a.role;
  const type = a.src.split("/")[1];
  if (["voice", "music", "sfx", "ambience"].includes(type)) return type;
  return a.src === "audio/mix.wav" ? "mix" : "audio";
}
export function audioSettings(src, n, i) {
  return {
    id: "track-" + i,
    sourceId: src.id,
    start: src.start ?? 0,
    duration: src.duration ?? n - (src.start ?? 0),
    trim: src.trim ?? 0,
    offset: 0,
    volume: src.volume ?? 100,
    muted: src.muted ?? false,
    loop: src.loop ?? false,
    fadeIn: src.fadeIn ?? 0,
    fadeOut: src.fadeOut ?? 0,
  };
}
export const isMuted = (track, source, edits) =>
  track.muted || (edits.musicMuted && audioRole(source, track) === "music");
export function activeTracks(meta, edits) {
  if (!edits.volume) return [];
  return edits.tracks.flatMap((track) => {
    const source = meta.audio.find((a) => a.id === track.sourceId);
    return source && track.volume && !isMuted(track, source, edits)
      ? [{ ...track, src: source.src }]
      : [];
  });
}
// During a split, preserve the phase of a loop and the original fade envelope.
export function fadeGain(track, f) {
  const { fadeIn, fadeOut, duration, fadeHead = 0, fadeTail = 0 } = track;
  return (
    (fadeIn ? clamp((fadeHead + f) / fadeIn, 0, 1) : 1) *
    (fadeOut ? clamp((duration + fadeTail - f) / fadeOut, 0, 1) : 1)
  );
}
export function textLayer(meta, frame) {
  return {
    id: uid("text"),
    type: "text",
    text: "Văn bản mới",
    start: frame,
    duration: Math.min(meta.frames - frame, 3 * meta.fps),
    x: 50,
    y: 37,
    width: 84,
    opacity: 100,
    rotation: 0,
    hidden: false,
    color: "#ffffff",
    font: "Arial",
    size: Math.max(12, Math.round(Math.min(meta.width, meta.height) * 0.092)),
    bold: true,
    italic: false,
    align: "center",
    background: false,
    backgroundColor: "#12131b",
    shadow: true,
  };
}
export function overlay(meta, asset, frame) {
  return {
    id: uid(asset.kind),
    type: asset.kind,
    sourceId: asset.id,
    start: frame,
    duration: Math.min(meta.frames - frame, asset.duration ?? 3 * meta.fps),
    offset: 0,
    width: asset.kind === "video" ? 100 : 42,
    x: 50,
    y: 50,
    opacity: 100,
    rotation: 0,
    hidden: false,
  };
}
export function layerValues(meta, edits, frame) {
  const values = { ...meta.defaults, ...edits.values };
  // Boolean bindings are opt-in. Removing a bound layer means off, even if
  // the old default for that control was on.
  for (const key of meta.layerKeys) values[key] = false;
  for (const layer of edits.layers)
    if (layer.type === "control" && !layer.hidden && contains(layer, frame))
      values[layer.key] = true;
  return values;
}
export function splitItem(item, frame, id = uid("cut")) {
  if (frame <= item.start || frame >= endOf(item)) return null;
  const left = frame - item.start,
    right = item.duration - left;
  const a = { ...item, duration: left };
  const b = { ...item, id, start: frame, duration: right };
  if ("offset" in item && item.type !== "image") b.offset += left;
  if ("fadeIn" in item) {
    a.fadeTail = (item.fadeTail ?? 0) + right;
    b.fadeHead = (item.fadeHead ?? 0) + left;
  }
  return [a, b];
}
export function resizeAudio(t) {
  const max = t.duration + (t.fadeHead ?? 0) + (t.fadeTail ?? 0);
  return {
    ...t,
    fadeIn: Math.min(t.fadeIn, max),
    fadeOut: Math.min(t.fadeOut, max),
  };
}
export function bounds(item, meta, neighbors = []) {
  const idx = neighbors.findIndex((c) => c.id === item.id);
  const min = idx > 0 ? endOf(neighbors[idx - 1]) : 0;
  let max = idx >= 0 ? (neighbors[idx + 1]?.start ?? meta.frames) : meta.frames;
  if ("span" in item)
    max = Math.min(
      max,
      item.start +
        (meta.v4 ? item.span : Math.max(item.span, meta.frames)) -
        item.offset,
    );
  if (item.type === "video")
    max = Math.min(
      max,
      item.start +
        meta.media.find((m) => m.id === item.sourceId).duration -
        item.offset,
    );
  return { min, max };
}
export function adjustItem(item, mode, delta, meta, neighbors = []) {
  if (!delta) return item;
  const { min, max } = bounds(item, meta, neighbors);
  const cut = { ...item };
  if (mode === "move") {
    const neighbor = neighbors.findIndex((c) => c.id === item.id);
    const limit =
      neighbor >= 0
        ? (neighbors[neighbor + 1]?.start ?? meta.frames)
        : meta.frames;
    cut.start = clamp(item.start + delta, min, limit - item.duration);
  } else if (mode === "left") {
    const timed = "offset" in item && item.type !== "image";
    const earliest = timed ? Math.max(min, item.start - item.offset) : min;
    const latest = timed
      ? item.start +
        Math.min(item.duration - 1, Number.MAX_SAFE_INTEGER - item.offset)
      : endOf(item) - 1;
    cut.start = clamp(item.start + delta, earliest, latest);
    const shift = cut.start - item.start;
    cut.duration -= shift;
    if (timed) cut.offset += shift;
    if ("fadeIn" in cut) cut.fadeHead = 0;
  } else if (mode === "right") {
    cut.duration = clamp(item.duration + delta, 1, max - item.start);
    if ("span" in cut) cut.span = Math.max(cut.span, cut.offset + cut.duration);
    if ("fadeIn" in cut) cut.fadeTail = 0;
  }
  return "fadeIn" in cut ? resizeAudio(cut) : cut;
}
export function reorderClips(clips, index, target) {
  if (index === target || target < 0 || target >= clips.length) return clips;
  // A move by insertion preserves the gaps between slots, not absolute clip starts.
  const gaps = clips.map((c, i) => c.start - (i ? endOf(clips[i - 1]) : 0));
  const out = clips.slice();
  out.splice(target, 0, ...out.splice(index, 1));
  let start = 0;
  return out.map((c, i) => {
    start += gaps[i];
    const item = { ...c, start };
    start += item.duration;
    return item;
  });
}
export function placeScene(meta, clips, sourceId, frame) {
  const src = meta.shots.find((s) => s.id === sourceId);
  const gap = clips.find((c) => c.start > frame)?.start ?? meta.frames;
  if (clips.some((c) => contains(c, frame)) || gap <= frame) return null;
  return {
    id: uid("clip"),
    sourceId,
    start: frame,
    offset: 0,
    duration: Math.min(src.duration, gap - frame),
    span: src.duration,
    zoom: 100,
    light: 100,
    hidden: false,
  };
}
export function editItem(edits, sel, patch) {
  const list = edits[sel.kind];
  return {
    ...edits,
    [sel.kind]: list.map((item) =>
      item.id === sel.id ? { ...item, ...patch } : item,
    ),
  };
}
export const itemFor = (edits, sel) =>
  sel && Array.isArray(edits[sel.kind])
    ? edits[sel.kind].find((item) => item.id === sel.id)
    : undefined;
export function dropItem(edits, sel) {
  if (sel?.kind === "captions")
    return { ...edits, captions: false, captionsRemoved: true };
  if (!itemFor(edits, sel)) return edits;
  return {
    ...edits,
    [sel.kind]: edits[sel.kind].filter((item) => item.id !== sel.id),
  };
}
export function snapDelta(item, mode, delta, candidates, tolerance) {
  let best = tolerance + 1,
    result = delta;
  const edges =
    mode === "move"
      ? [item.start, endOf(item)]
      : [mode === "left" ? item.start : endOf(item)];
  for (const target of candidates)
    for (const edge of edges) {
      const distance = Math.abs(edge + delta - target);
      if (distance <= tolerance && distance < best) {
        best = distance;
        result = target - edge;
      }
    }
  return result;
}

// Caption times are in seconds. Keep a reference to the original word so a
// timeline cut never shifts text overrides onto the wrong word.
export function captionWords(meta, edits) {
  const cues =
    edits.captionTimings ??
    meta.words.map(({ s, e }, index) => ({ index, s, e }));
  return cues.map(({ index, s, e }) => ({
    index,
    s,
    e,
    w: edits.text[index],
    p: meta.words[index].p ?? "",
  }));
}

function rippleList(list, start, end) {
  const length = end - start;
  return list.flatMap((item) => {
    const stop = endOf(item);
    if (stop <= start) return [item];
    if (item.start >= end) return [{ ...item, start: item.start - length }];
    if (item.start >= start && stop <= end) return [];
    // A still, a title or a control has no internal media clock to skip.
    if (["control", "text", "image"].includes(item.type)) {
      const left = Math.max(0, start - item.start);
      const right = Math.max(0, stop - end);
      return [
        { ...item, start: Math.min(start, item.start), duration: left + right },
      ];
    }
    const result = [];
    if (item.start < start) result.push(splitItem(item, start)[0]);
    if (stop > end) {
      const [, right] = splitItem(item, end);
      result.push({ ...right, start, id: result.length ? right.id : item.id });
    }
    return result;
  });
}

// Delete one interval across all lanes. This is one undoable operation.
// The original source duration, shot order and media remain untouched.
export function rippleDelete(meta, edits, cut) {
  const start = cut.start,
    end = endOf(cut);
  const frames = (edits.timelineFrames ?? meta.frames) - cut.duration;
  if (
    frames < 1 ||
    start < 0 ||
    end > frames + cut.duration ||
    cut.duration < 1
  )
    return edits;
  const map = (f) => Math.min(f, start) + Math.max(0, f - end);
  let from = map(edits.from),
    to = map(edits.to + 1) - 1;
  if (from > to) {
    from = 0;
    to = frames - 1;
  }
  const captions = captionWords(meta, edits);
  const shift = (t) =>
    Math.min(frames / meta.fps, map(t * meta.fps) / meta.fps);
  const captionTimings = captions
    .filter(
      ({ s, e }) =>
        s * meta.fps < start || e * meta.fps > end || s * meta.fps >= end,
    )
    .map(({ index, s, e }) => ({ index, s: shift(s), e: shift(e) }));
  return {
    ...edits,
    from,
    to,
    timelineFrames: frames,
    captionTimings,
    clips: rippleList(edits.clips, start, end),
    tracks: rippleList(edits.tracks, start, end),
    layers: rippleList(edits.layers, start, end),
  };
}

// Appending footage may grow the edit beyond the original composition. Keep
// an explicit in/out selection and any deliberately trimmed layers as-is.
export function extendTimeline(meta, edits, frames) {
  const old = edits.timelineFrames ?? meta.frames;
  if (frames <= old) return edits;
  return {
    ...edits,
    timelineFrames: frames,
    to: edits.to === old - 1 ? frames - 1 : edits.to,
    layers: edits.layers.map((l) =>
      l.type === "control" && l.start === 0 && l.duration === old
        ? { ...l, duration: frames }
        : l,
    ),
  };
}
