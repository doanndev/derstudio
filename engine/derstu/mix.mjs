import { activeTracks } from "./timeline.mjs";

// Mix the same windows the Player hears. Apply source trim before the loop
// and cut the loop afterwards so splitting never restarts an audio source.
export function mixArgs(meta, picture, output) {
  const { edits, fps, frames } = meta;
  const args = ["-v", "error", "-y", "-i", picture];
  const filters = ["anullsrc=r=48000:cl=stereo:d=" + frames / fps + "[base]"];
  const inputs = ["[base]"];
  const samples = (f) => Math.round((f * 48000) / fps);
  activeTracks(meta, edits).forEach((t, i) => {
    args.push("-i", t.src);
    const chain = [
      "aresample=48000",
      "aformat=channel_layouts=stereo",
      "atrim=start_sample=" + samples(t.trim),
      "asetpts=PTS-STARTPTS",
    ];
    if (t.loop) chain.push("aloop=loop=-1:size=2147483647");
    const head = t.fadeHead ?? 0,
      tail = t.fadeTail ?? 0;
    if (t.fadeIn)
      chain.push(
        "afade=t=in:ss=" +
          samples(t.offset - head) +
          ":ns=" +
          samples(t.fadeIn),
      );
    if (t.fadeOut)
      chain.push(
        "afade=t=out:ss=" +
          samples(t.offset + t.duration + tail - t.fadeOut) +
          ":ns=" +
          samples(t.fadeOut),
      );
    chain.push(
      "atrim=start_sample=" +
        samples(t.offset) +
        ":end_sample=" +
        samples(t.offset + t.duration),
      "asetpts=PTS-STARTPTS",
      "volume=" + t.volume / 100,
      "adelay=" + samples(t.start) + "S:all=1",
    );
    filters.push("[" + (i + 1) + ":a]" + chain.join(",") + "[a" + i + "]");
    inputs.push("[a" + i + "]");
  });
  filters.push(
    inputs.join("") +
      "amix=inputs=" +
      inputs.length +
      ":duration=first:normalize=0,volume=" +
      edits.volume / 100 +
      ",atrim=start_sample=" +
      samples(edits.from) +
      ":end_sample=" +
      samples(edits.to + 1) +
      ",asetpts=PTS-STARTPTS[mix]",
  );
  return [
    ...args,
    "-filter_complex",
    filters.join(";"),
    "-map",
    "0:v",
    "-map",
    "[mix]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    output,
  ];
}
