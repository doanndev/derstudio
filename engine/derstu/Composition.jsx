import React, { createContext, useContext, useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useCurrentScale,
} from "remotion";
import Project from "./src/index.tsx";
import scenes from "./registry";
import { Captions } from "./Captions";
import meta from "./runtime.json";
import {
  captionWords,
  activeTracks,
  clipsFor,
  contains,
  fadeGain,
  layerValues,
  sceneAt,
} from "./timeline.mjs";

// The editor supplies interaction handles through a context. It is absent
// when Remotion renders a still or movie.
export const CanvasTools = createContext(null);
function Handles({ item, tools }) {
  const scale = useCurrentScale() || 1;
  const turnBelow = item.y < 18;
  return (
    <>
      {[
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ].map(([x, y], i) => (
        <div
          key={i}
          className="overlay-grip"
          aria-hidden="true"
          data-corner={i}
          title="Đổi kích thước"
          style={{
            left: x + "%",
            top: y + "%",
            transform: "translate(-50%, -50%) scale(" + 1 / scale + ")",
            cursor: i % 2 ? "nesw-resize" : "nwse-resize",
          }}
          onPointerDown={(e) => tools.transform(e, item, "size")}
        />
      ))}
      <div
        className="overlay-grip turn"
        aria-hidden="true"
        title="Xoay lớp · Giữ Shift để xoay từng 15°"
        style={{
          left: "50%",
          top: turnBelow ? "calc(100% + " + 24 / scale + "px)" : -24 / scale,
          transform: "translate(-50%, -50%) scale(" + 1 / scale + ")",
        }}
        onPointerDown={(e) => tools.transform(e, item, "angle")}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 10a8 8 0 1 1 1 7M4 4v6h6" />
        </svg>
      </div>
    </>
  );
}
function Overlay({ item, media }) {
  const tools = useContext(CanvasTools);
  const selected = tools?.selected === item.id;
  const asset = item.sourceId && media.find((m) => m.id === item.sourceId);
  const contentStyle = {
    display: "block",
    width: "100%",
    maxWidth: "100%",
    pointerEvents: "none",
  };
  const color = item.color;
  return (
    <div
      data-overlay={item.id}
      style={{
        position: "absolute",
        left: item.x + "%",
        top: item.y + "%",
        transform: "translate(-50%, -50%) rotate(" + item.rotation + "deg)",
        width: item.width + "%",
        pointerEvents: tools ? "auto" : "none",
        touchAction: "none",
        cursor: tools ? "move" : "default",
        userSelect: "none",
        outline: selected
          ? Math.max(1, meta.width / 600) + "px solid #cefc78"
          : "none",
        outlineOffset: 4,
        fontFamily: item.font,
        fontSize: item.size,
        fontWeight: item.bold ? 700 : 400,
        fontStyle: item.italic ? "italic" : "normal",
        lineHeight: 1.16,
        textAlign: item.align,
        color,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        textShadow: item.shadow ? "0 0.04em 0.16em rgba(0,0,0,.7)" : "none",
      }}
      onPointerDown={tools ? (e) => tools.drag(e, item) : undefined}
      onDoubleClick={
        tools
          ? (e) => {
              e.stopPropagation();
              tools.edit(item);
            }
          : undefined
      }
      onClick={tools ? (e) => e.stopPropagation() : undefined}
    >
      <div style={{ opacity: item.opacity / 100 }}>
        {item.type === "text" ? (
          <span
            style={
              item.background
                ? {
                    backgroundColor: item.backgroundColor,
                    padding: ".04em .22em",
                    boxDecorationBreak: "clone",
                    WebkitBoxDecorationBreak: "clone",
                  }
                : undefined
            }
          >
            {item.text || "\u200b"}
          </span>
        ) : item.type === "image" ? (
          <Img src={staticFile(asset.src)} style={contentStyle} />
        ) : (
          <OffthreadVideo
            src={staticFile(asset.src)}
            trimBefore={item.offset}
            muted
            style={contentStyle}
          />
        )}
      </div>
      {selected && <Handles {...{ item, tools }} />}
    </div>
  );
}

function Scene({ clip, frame, quality, scale, properties }) {
  const { source, local, from, scene } = sceneAt(meta, clip, frame);
  return (
    <AbsoluteFill
      style={{
        transform: "scale(" + clip.zoom / 100 + ")",
        filter: clip.light === 100 ? "none" : "brightness(" + clip.light + "%)",
      }}
    >
      <Sequence
        from={from}
        durationInFrames={meta.v4 ? meta.durationInFrames : clip.span}
      >
        <Project
          Scene={scenes[source]}
          scene={scene}
          frame={local}
          duration={clip.span}
          properties={properties}
          quality={quality}
          scale={scale}
        />
      </Sequence>
    </AbsoluteFill>
  );
}
function Track({ track, master }) {
  const local = useCurrentFrame() - track.offset;
  return (
    <Audio
      src={staticFile(track.src)}
      trimBefore={track.trim}
      loop={track.loop}
      volume={(fadeGain(track, local) * track.volume * master) / 10000}
    />
  );
}
export function Movie({ edits, quality, scale, resources = meta }) {
  const frame = useCurrentFrame();
  const clips = useMemo(() => clipsFor(meta, edits), [edits]);
  const clip = clips.find((c) => contains(c, frame));
  const tracks = useMemo(
    () => activeTracks(resources, edits),
    [resources, edits],
  );
  const words = useMemo(
    () => captionWords(meta, edits),
    [edits.text, edits.captionTimings],
  );
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
      {clip && !clip.hidden && !edits.videoHidden && (
        <Scene
          clip={clip}
          frame={frame}
          quality={quality}
          scale={scale}
          properties={layerValues(meta, edits, frame)}
        />
      )}
      {edits.captions && !edits.captionsRemoved && (
        <Captions
          words={words}
          style={{
            ...meta.style,
            y: edits.y / 100,
            font: edits.font,
            color: edits.color,
            size: edits.size,
          }}
        />
      )}
      {edits.layers.map(
        (l) =>
          l.type !== "control" &&
          !l.hidden &&
          contains(l, frame) && (
            <Sequence
              layout="none"
              key={l.id}
              from={l.start}
              durationInFrames={l.duration}
            >
              <Overlay item={l} media={resources.media} />
            </Sequence>
          ),
      )}
      {tracks.map(
        (t) =>
          contains(t, frame) && (
            <Sequence
              layout="none"
              key={t.id}
              from={t.start - t.offset}
              durationInFrames={t.duration + t.offset}
            >
              <Track track={t} master={edits.volume} />
            </Sequence>
          ),
      )}
    </AbsoluteFill>
  );
}
