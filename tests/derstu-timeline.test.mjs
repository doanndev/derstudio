import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";
import { inspect } from "../engine/derstu/format.mjs";
import { createExample } from "../engine/derstu/example.mjs";
import { temp, remove, pack, unpack } from "../engine/derstu/project.mjs";
import { mixArgs } from "../engine/derstu/mix.mjs";
import {
  captionWords,
  rippleDelete,
  clipsFor,
  sceneAt,
  layerValues,
  activeTracks,
  adjustItem,
  fadeGain,
  splitItem,
  reorderClips,
  placeScene,
  dropItem,
  snapDelta,
  contains,
  overlay,
  audioSettings,
} from "../engine/derstu/timeline.mjs";

const setup = (t) => {
  const dir = temp();
  t.after(() => remove(dir));
  const root = createExample(dir);
  const meta = inspect(root);
  const edits = { ...meta.edits, clips: clipsFor(meta, meta.edits) };
  return { dir, root, meta, edits };
};
test("split, reposition, reorder and restore preserve both native and absolute V4 source clocks", (t) => {
  const { meta, edits } = setup(t);
  const [first, second] = edits.clips;
  assert.equal(splitItem(first, 0), null);
  assert.equal(splitItem(first, 96), null);
  const [head, tail] = splitItem(second, 117, "tail");
  assert(!contains(head, 117));
  assert(contains(tail, 117));
  const clips = reorderClips([first, head, tail], 2, 0);
  assert.deepEqual(
    clips.map((c) => c.start),
    [0, 75, 171],
  );
  for (let f = 0; f < tail.duration; f++) {
    const at = sceneAt(meta, clips[0], f);
    assert.equal(at.local, 21 + f);
    assert.equal(f - at.from, at.local);
    const v4 = sceneAt({ ...meta, v4: true }, clips[0], f);
    assert.equal(f - v4.from, 117 + f);
    assert.equal(v4.source, 1);
  }
  const trimmed = adjustItem(first, "left", 40, meta, edits.clips);
  assert.equal(trimmed.offset, 40);
  assert.equal(trimmed.duration, 56);
  const restored = adjustItem(trimmed, "left", -200, meta, [trimmed, second]);
  assert.deepEqual(restored, first);
  assert.equal(placeScene(meta, [first, tail], first.sourceId, 90), null);
  const inGap = placeScene(meta, [first, tail], second.sourceId, 96);
  assert.equal(inGap.duration, 21);
  const extended = adjustItem(clips[0], "right", 999, meta);
  assert.equal(extended.offset + extended.duration, meta.frames);
  const v4 = adjustItem(clips[0], "right", 999, { ...meta, v4: true });
  assert.equal(v4.duration, tail.duration);
  assert.equal(snapDelta(first, "move", 2, [4, 98], 4), 2);
});
test("a deleted layer stays disabled on reload, without deleting original controls or media", async (t) => {
  const { root, dir, meta, edits } = setup(t);
  const control = edits.layers.find((l) => l.type === "control");
  assert.equal(layerValues(meta, edits, 0)[control.key], true);
  const removed = dropItem(
    { ...edits, values: { [control.key]: true } },
    { kind: "layers", id: control.id },
  );
  assert.equal(layerValues(meta, removed, 0)[control.key], false);
  const edited = dropItem(
    { ...removed, musicMuted: true },
    { kind: "tracks", id: edits.tracks[1].id },
  );
  assert.deepEqual(activeTracks(meta, edited), []);
  await pack(root, dir + "/edited.derstu", edited);
  const reopened = await unpack(dir + "/edited.derstu", dir + "/copy");
  assert.deepEqual(reopened.edits, edited);
  assert.deepEqual(reopened.sourceLayers, meta.sourceLayers);
  assert.equal(layerValues(reopened, edited, 0)[control.key], false);
  assert(fs.existsSync(dir + "/copy/" + meta.audio[1].src));
  assert.deepEqual(inspect(root).edits, meta.edits);
  const blank = { ...edits, clips: [], tracks: [], layers: [] };
  assert.deepEqual(clipsFor(meta, inspect(root, blank).edits), []);
});
test("old 1.0 positional audio is upgraded once and music mute leaves every other track intact", (t) => {
  const { root, meta, edits } = setup(t);
  const file = root + "/derstu.json";
  const m = JSON.parse(fs.readFileSync(file));
  fs.writeFileSync(file, JSON.stringify({ ...m, version: "1.0.0" }));
  const tracks = edits.tracks.map(
    ({ id, sourceId, offset, ...track }) => track,
  );
  const loaded = inspect(root, { tracks }).edits;
  assert.deepEqual(loaded.tracks, edits.tracks);
  assert.deepEqual(
    activeTracks(meta, { ...loaded, musicMuted: true }).map((t) => t.sourceId),
    ["chime"],
  );
  assert.deepEqual(activeTracks(meta, { ...loaded, volume: 0 }), []);
  assert.throws(() => inspect(root, { tracks: tracks.slice(1) }));
});
test("reject invalid clip references, duplicate ids, overlap, transform, audio and timing", (t) => {
  const { root, edits } = setup(t);
  const [a, b] = edits.clips;
  const text = edits.layers.find((l) => l.type === "text");
  const track = edits.tracks[0];
  for (const fragment of [
    { clips: [a, { ...b, start: 95 }] },
    { clips: [{ ...a, offset: 1 }] },
    { clips: [{ ...a, sourceId: "invalid" }] },
    { clips: [{ ...a, span: 193 }] },
    { clips: [a, { ...b, id: a.id }] },
    { layers: [{ ...text, text: 9 }] },
    { layers: [{ ...text, start: -1 }] },
    { layers: [{ ...text, duration: 193 }] },
    { layers: [{ ...text, hidden: 1 }] },
    { layers: [{ ...text, x: NaN }] },
    { layers: [{ ...text, opacity: 101 }] },
    { layers: [{ ...text, type: "control", key: "noSuchKey" }] },
    { tracks: [{ ...track, fadeHead: 1 }] },
    { tracks: [{ ...track, volume: 150 }] },
    { tracks: [{ ...track, sourceId: "noSuchSource" }] },
    { tracks: [track, track] },
    { musicMuted: "false" },
    { videoHidden: null },
  ])
    assert.throws(() => inspect(root, { ...edits, ...fragment }));
});
test("an imported video cannot be trimmed beyond the source and still images have no source offset", (t) => {
  const { meta } = setup(t);
  const video = { id: "vid", kind: "video", duration: 27 };
  const v = overlay(meta, video, 20);
  const cut = splitItem(v, 29, "second")[1];
  const edited = adjustItem(cut, "right", 100, { ...meta, media: [video] });
  assert.equal(edited.duration, 18);
  assert.equal(edited.offset, 9);
  const image = overlay(meta, { id: "img", kind: "image" }, 20);
  assert.equal(adjustItem(image, "left", -20, meta).start, 0);
  assert.equal(splitItem(image, 31, "cut")[1].offset, 0);
});
test("FFmpeg trimmed loop keeps phase and fade at splits, export range and master mute", (t) => {
  const dir = temp();
  t.after(() => remove(dir));
  const src = dir + "/tone.wav",
    pic = dir + "/image.mp4";
  const ff = (...args) =>
    execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
  ff(
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=317:sample_rate=48000:duration=0.318",
    src,
  );
  ff(
    "-f",
    "lavfi",
    "-i",
    "color=s=16x16:r=24:d=2",
    "-an",
    "-c:v",
    "libx264",
    pic,
  );
  const audio = [
    {
      id: "tone",
      src,
      role: "music",
      trim: 1,
      loop: true,
      fadeIn: 16,
      fadeOut: 17,
      volume: 75,
    },
  ];
  const track = audioSettings(audio[0], 48, 0);
  const [first, second] = splitItem(track, 8, "cut");
  const tracks = [first, ...splitItem(second, 39, "end")];
  for (let i = 0; i < 48; i++) {
    const item = tracks.find((o) => contains(o, i));
    assert.equal(fadeGain(item, i - item.start), fadeGain(track, i));
  }
  function mix(list, from = 0, to = 47, musicMuted = false) {
    const args = mixArgs(
      {
        frames: 48,
        fps: 24,
        audio,
        edits: { from, to, volume: 90, tracks: list, musicMuted },
      },
      pic,
      "unused.mp4",
    );
    return ff(
      ...args.slice(0, args.indexOf("-map")),
      "-map",
      "[mix]",
      "-f",
      "s16le",
      "pipe:1",
    );
  }
  const result = mix([track]);
  assert.equal(result.length, 48000 * 2 * 4);
  assert(result.some((x) => x));
  assert(result.equals(mix(tracks)));
  assert(result.subarray(6 * 8000, 42 * 8000).equals(mix(tracks, 6, 41)));
  assert(mix(tracks, 6, 41, true).every((x) => x === 0));
});
test("ripple delete is frame-accurate across picture, words, music, video and fixed layers", async (t) => {
  const { dir, root } = setup(t);
  fs.writeFileSync(
    root + "/captions/captions.json",
    JSON.stringify({
      words: [
        { w: "A", s: 0, e: 0.75 },
        { w: "B", s: 1, e: 1.75 },
        { w: "C", s: 2.1, e: 2.9 },
        { w: "D", s: 3.25, e: 4.5 },
        { w: "E", s: 7, e: 8 },
      ],
    }),
  );
  const meta = inspect(root),
    [first, next] = clipsFor(meta, meta.edits);
  const [left, rest] = splitItem(first, 36);
  const [cut, right] = splitItem(rest, 84);
  const edits = {
    ...meta.edits,
    clips: [left, cut, right, next],
    from: 12,
    to: 191,
  };
  const ripple = rippleDelete(meta, edits, cut);
  assert.equal(ripple.timelineFrames, 144);
  assert.equal(ripple.to, 143);
  assert.equal(ripple.from, 12);
  assert.deepEqual(
    ripple.clips.map((c) => [c.start, c.duration, c.offset]),
    [
      [0, 36, 0],
      [36, 12, 84],
      [48, 96, 0],
    ],
  );
  assert.deepEqual(
    ripple.tracks.map((c) => [c.start, c.duration, c.offset]),
    [
      [0, 36, 0],
      [36, 108, 84],
      [48, 24, 0],
    ],
  );
  assert.deepEqual(
    ripple.layers.map((c) => c.duration),
    [144, 144, 144, 48, 96],
  );
  assert.deepEqual(
    captionWords(meta, ripple).map((w) => [w.w, w.s, w.e]),
    [
      ["A", 0, 0.75],
      ["B", 1, 1.5],
      ["D", 1.5, 2.5],
      ["E", 5, 6],
    ],
  );
  const trimmed = inspect(root, ripple);
  assert.equal(trimmed.frames, 144);
  assert.equal(trimmed.durationInFrames, 192);
  assert.throws(() =>
    inspect(root, { ...ripple, captionTimings: [{ index: 0, s: 1, e: 9 }] }),
  );
  await pack(root, dir + "/cut.derstu", ripple);
  const reopened = await unpack(dir + "/cut.derstu", dir + "/reopened");
  assert.deepEqual(reopened.edits, ripple);
  const again = rippleDelete(reopened, ripple, ripple.clips[0]);
  assert.equal(inspect(root, again).frames, 108);
  assert.equal(again.tracks[0].offset, 84);
  assert.deepEqual(
    captionWords(meta, again).map((w) => w.w),
    ["D", "E"],
  );
});
