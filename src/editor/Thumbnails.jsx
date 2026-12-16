import { memo, useRef, useEffect, useState, useMemo } from "react";
import { Player } from "@remotion/player";

// Render source scenes sequentially. One small, silent player is shared by
// the bin and timeline. Editing and playback never seek this player.
export const Thumbnails = memo(function Thumbnails({
  initial,
  Movie,
  onFrame,
}) {
  const [index, next] = useState(0);
  const container = useRef(null),
    player = useRef(null);
  const shot = initial.shots[index];
  const inputProps = useMemo(
    () => ({
      quality: 0,
      scale: Math.min(1, 320 / Math.max(initial.width, initial.height)),
      edits: {
        ...initial.edits,
        volume: 0,
        captions: false,
        videoHidden: false,
        clips: initial.shots.map((s) => ({
          id: s.id,
          sourceId: s.id,
          start: s.start,
          duration: s.duration,
          span: s.duration,
          offset: 0,
          zoom: 100,
          light: 100,
        })),
        layers: initial.sourceLayers.filter((l) => l.type === "control"),
      },
    }),
    [initial],
  );
  useEffect(() => {
    if (!shot || !player.current) return;
    const frame =
      shot.start + Math.min(initial.fps, Math.floor(shot.duration / 2));
    player.current.seekTo(frame);
    let pending,
      attempt = 0;
    function read() {
      const source = container.current?.querySelector("canvas,video,img");
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(initial.width * inputProps.scale));
      out.height = Math.max(1, Math.round(initial.height * inputProps.scale));
      try {
        if (source && player.current?.getCurrentFrame() === frame) {
          const ctx = out.getContext("2d");
          ctx.drawImage(source, 0, 0, out.width, out.height);
          if (
            ctx.getImageData(0, 0, out.width, out.height).data.some((v) => v)
          ) {
            const url = out.toDataURL("image/webp", 0.82);
            onFrame((prev) => ({ ...prev, [shot.id]: url }));
            next((i) => i + 1);
            return;
          }
        }
      } catch {
        /* Unsupported or cross-origin media uses the numbered fallback. */
      }
      if (++attempt < 10) pending = setTimeout(read, 120);
      else next((i) => i + 1);
    }
    pending = setTimeout(read, 150);
    return () => clearTimeout(pending);
  }, [shot, initial, inputProps, onFrame]);
  if (!shot) return null;
  return (
    <div
      aria-hidden="true"
      inert
      ref={container}
      className="thumbnail-renderer"
    >
      <Player
        ref={player}
        component={Movie}
        inputProps={inputProps}
        compositionWidth={initial.width}
        compositionHeight={initial.height}
        durationInFrames={initial.durationInFrames}
        fps={initial.fps}
        initiallyMuted
        numberOfSharedAudioTags={0}
        style={{ width: "100%" }}
        errorFallback={() => null}
      />
    </div>
  );
});
