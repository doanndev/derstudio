import assert from "node:assert/strict";
const range = (x, l, h) => Number.isFinite(x) && x >= l && x <= h;
export function validateSound({ effects = [], music }, n) {
  const cue = (x) => Number.isFinite(x) && x >= 0 && x < n;
  assert(Array.isArray(effects), "Expected effects array");
  for (const e of effects)
    assert(
      Array.isArray(e) &&
        e.length === 3 &&
        cue(e[0]) &&
        [
          "waves",
          "swell",
          "click",
          "step",
          "meow",
          "radio",
          "chime",
          "whistle",
        ].includes(e[1]) &&
        range(e[2], -1, 1),
      "Invalid effect " + e,
    );
  if (music)
    assert(
      Array.isArray(music.dip) &&
        music.dip.length === 5 &&
        music.dip.every((x, i) => cue(x) && (!i || x > music.dip[i - 1])) &&
        cue(music.resolution) &&
        range(music.stepSeconds, 0.12, 0.7),
      "Invalid music",
    );
  return {
    effects,
    music: music ?? {
      dip: [0.42, 0.44, 0.48, 0.56, 0.61].map((x) => x * n),
      resolution: n * 0.76,
      stepSeconds: 0.275,
      lufs: -14.1,
      peak: -2,
    },
  };
}

