import React, {
  memo,
  useRef,
  useEffect,
  useState,
  useLayoutEffect,
  useMemo,
} from "react";
import { Icon, Tool } from "./Icon";
import { time, gesture, roles, pad } from "./history";
import {
  adjustItem,
  clamp,
  snapDelta,
  audioRole,
  isMuted,
  contains,
  endOf,
  reorderClips,
  editItem,
} from "../../engine/derstu/timeline.mjs";

const peaksCache = new Map();
const Wave = memo(function Wave({ src, t, width, fps }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let active = true;
    setData(null);
    const key = src.url ?? src.id;
    if (!peaksCache.has(key)) {
      const load = src.url
        ? import("../browser/media").then(({ waveform }) =>
            waveform(src.url, fps),
          )
        : fetch("peaks/" + src.id).then((r) => (r.ok ? r.json() : null));
      peaksCache.set(
        key,
        load.catch(() => null),
      );
    }
    peaksCache.get(key).then((v) => {
      if (active) setData(v);
    });
    return () => {
      active = false;
    };
  }, [src.id, src.url, fps]);
  const d = useMemo(() => {
    if (!data || data.frames <= t.trim) return "";
    const { peaks, frames } = data;
    const length = frames - t.trim;
    const path = [];
    const n = clamp(Math.round(width / 2), 1, 2400);
    for (let i = 0; i < n; i++) {
      const f = t.offset + (i / n) * t.duration;
      const at = t.trim + (t.loop ? f % length : f);
      const p =
        at >= frames ? 0 : peaks[Math.floor((at / frames) * peaks.length)];
      const h = (p / 100) * 12;
      path.push(
        "M" +
          (((i + 0.5) * 1200) / n).toFixed(2) +
          " " +
          (13 - h).toFixed(1) +
          "v" +
          (h * 2).toFixed(1),
      );
    }
    return path.join("");
  }, [data, width, t.offset, t.trim, t.loop, t.duration]);
  return (
    <svg
      className="waveform"
      viewBox="0 0 1200 26"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={d}
        stroke="currentColor"
        vectorEffect="non-scaling-stroke"
        strokeWidth="1.35"
      />
    </svg>
  );
});
const Ruler = memo(function Ruler({ meta, width }) {
  const { fps, frames } = meta;
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 3600, 7200].map(
    (s) => s * fps,
  );
  const size =
    [1, 2, 5, 10, ...step, Math.ceil(frames / 3)].find(
      (n) => (n * width) / frames >= 75,
    ) || frames;
  const ticks = [];
  for (let i = 0; i < frames; i += size) {
    const px = (i * width) / frames;
    if (width - px < 42 && i) continue;
    ticks.push(
      <span key={i} style={{ left: px }}>
        {time(i, fps, size % fps === 0)}
      </span>,
    );
  }
  // Minor ticks always land on a whole frame (e.g. 6f at 24 fps).
  const divisions = [5, 4, 3, 2, 1].find((n) => size % n === 0);
  const marks = [];
  for (let frame = 0; frame < frames; frame += size / divisions) {
    const x = ((frame * width) / frames).toFixed(2);
    marks.push("M" + x + " 8v-" + (frame % size === 0 ? 8 : 4));
  }
  return (
    <div className="ruler-scale">
      {ticks}
      <svg width={width} height="8" aria-hidden="true">
        <path d={marks.join("")} stroke="currentColor" />
      </svg>
    </div>
  );
});
function TrackHead({
  api,
  sel,
  label,
  icon,
  hidden,
  audio = false,
  main = false,
}) {
  const { selected } = api;
  const active =
    selected?.kind === sel.kind && (main || selected.id === sel.id);
  return (
    <div className={"track-head " + (active ? "is-current" : "")}>
      <button
        className="track-name"
        title={label}
        onClick={() => api.select(sel)}
      >
        <Icon name={icon} size={15} />
        <span>{label}</span>
      </button>
      <Tool
        icon={audio ? (hidden ? "mute" : "volume") : hidden ? "blind" : "eye"}
        label={
          (audio
            ? hidden
              ? "Bật tiếng "
              : "Tắt tiếng "
            : hidden
              ? "Hiện "
              : "Ẩn ") + label
        }
        aria-pressed={hidden}
        onClick={() =>
          main
            ? api.patch({ videoHidden: !api.edits.videoHidden })
            : api.toggle(sel)
        }
      />
      {!main ? (
        <Tool
          icon="trash"
          label={"Xóa " + label}
          onClick={() => api.remove(sel)}
        />
      ) : (
        <span className="head-space" />
      )}
    </div>
  );
}
function Clip({
  api,
  kind,
  item,
  label,
  type,
  width,
  peers,
  source,
  hidden,
  snap,
}) {
  const { edits, commit, meta, selected, frame, jump, select } = api;
  const sel = { kind, id: item.id };
  const active = selected?.kind === kind && selected.id === item.id;
  const px = (width * item.duration) / meta.frames;
  const lane = kind === "clips" ? peers : [];
  function drag(e, mode) {
    if (e.button !== 0 || api.busy) return;
    const element = e.currentTarget.closest(".clip");
    const viewport = element.closest(".track-scroll");
    const initial = viewport.scrollLeft;
    const offset = clamp(
      Math.floor(
        ((e.clientX - element.getBoundingClientRect().left) * meta.frames) /
          width,
      ),
      0,
      item.duration - 1,
    );
    const anchors = [0, meta.frames, frame, edits.from, edits.to + 1];
    for (const c of [...edits.clips, ...edits.layers, ...edits.tracks])
      if (c !== item) anchors.push(c.start, endOf(c));
    const group = Symbol("drag");
    select(sel, false, false);
    jump(
      mode === "right"
        ? endOf(item) - 1
        : mode === "left"
          ? item.start
          : item.start + offset,
    );
    let changed = false;
    gesture(
      e,
      (dx, dy, event) => {
        if (Math.abs(dx) < 3 && !changed) return;
        changed = true;
        const delta =
          ((dx + viewport.scrollLeft - initial) * meta.frames) / width;
        const d =
          snap && !event.shiftKey
            ? snapDelta(
                item,
                mode,
                Math.round(delta),
                anchors,
                Math.min(6, (6 * meta.frames) / width),
              )
            : Math.round(delta);
        if (mode === "move" && lane.length > 1) {
          const index = lane.indexOf(item);
          const target = lane.findIndex((c) =>
            contains(c, item.start + offset + d),
          );
          if (target >= 0 && index !== target) {
            const clips = reorderClips(lane, index, target);
            commit({ ...edits, clips }, group);
            jump(clips[target].start + offset);
            return;
          }
        }
        const next = adjustItem(item, mode, d, meta, lane);
        commit(editItem(edits, sel, next), group);
        jump(
          mode === "right"
            ? endOf(next) - 1
            : next.start + (mode === "move" ? offset : 0),
        );
      },
      (cancelled) => {
        if (cancelled && changed) commit(edits, group);
        else if (!changed && window.matchMedia("(max-width: 880px)").matches)
          api.setPanel("inspector");
      },
    );
  }
  return (
    <div
      className={[
        "clip",
        type,
        px < 82 ? "compact-clip" : "",
        active ? "is-selected" : "",
        hidden ? "is-off" : "",
        px < 36 ? "tiny" : "",
      ].join(" ")}
      style={{
        left: (item.start * width) / meta.frames,
        width: Math.max(px - 1, 1),
      }}
      data-clip={item.id}
      title={
        label +
        " · " +
        time(item.start, meta.fps) +
        " – " +
        time(endOf(item) - 1, meta.fps)
      }
      onPointerDown={(e) => drag(e, "move")}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        style={
          kind === "clips" && api.thumbs[item.sourceId]
            ? { backgroundImage: "url(" + api.thumbs[item.sourceId] + ")" }
            : undefined
        }
        aria-label={label}
        aria-pressed={active}
        onClick={(e) => {
          if (e.detail === 0) select(sel);
        }}
        onDoubleClick={() => api.editText(item)}
      >
        {source ? (
          <Wave src={source} t={item} width={px} fps={api.meta.fps} />
        ) : (
          <span>
            {kind === "clips" && px < 82 ? label.split("  ")[0] : label}
          </span>
        )}
      </button>
      <div
        className="handle left"
        title="Cắt đầu"
        onPointerDown={(e) => drag(e, "left")}
      />
      <div
        className="handle right"
        title="Cắt cuối"
        onPointerDown={(e) => drag(e, "right")}
      />
    </div>
  );
}
function layerLabel(item, meta) {
  if (item.type === "text") return item.text.trim() || "Văn bản";
  if (item.type === "control")
    return item.name || meta.controls.find((c) => c.key === item.key)?.label;
  return meta.media.find((a) => a.id === item.sourceId)?.name;
}
export function Timeline({ api }) {
  const { meta, edits, frame, selected, item, history, patch, jump, playing } =
    api;
  const [manualZoom, zoomTo] = useState(null),
    [snap, snapTo] = useState(true);
  const scroll = useRef(null),
    head = useRef(null);
  const [area, resize] = useState(850);
  // Keep clip labels and handles usable when the side panels collapse.
  const zoom =
    manualZoom ??
    (area < 540 ? clamp(Math.ceil((meta.shots.length * 44) / area), 1, 20) : 1);
  const width = Math.round(area * zoom);
  const px = (width * frame) / meta.frames;
  const { from, to } = edits;
  const clipped = from !== 0 || to !== meta.frames - 1;
  const mainSel = { kind: "clips", id: api.current?.id ?? edits.clips[0]?.id };
  const clips = edits.clips;
  const canCut = item && item.start < frame && endOf(item) > frame;
  useLayoutEffect(() => {
    const el = scroll.current;
    const observer = new ResizeObserver(() =>
      resize(Math.max(80, el.clientWidth - head.current.offsetWidth - 2)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (px < el.scrollLeft || px > el.scrollLeft + area - 1)
      el.scrollLeft = clamp(px - (playing ? 4 : area / 2), 0, width - area);
  }, [px, area, playing, width]);
  useLayoutEffect(() => {
    const el = scroll.current;
    const lane =
      el.querySelector(".lane:has(.is-selected)") ??
      el.querySelector(".lane:has(.is-current)");
    if (!lane) return;
    if (lane.offsetTop - 25 < el.scrollTop) el.scrollTop = lane.offsetTop - 25;
    else if (
      lane.offsetTop + lane.offsetHeight >
      el.scrollTop + el.clientHeight
    )
      el.scrollTop = lane.offsetTop + lane.offsetHeight - el.clientHeight;
  }, [selected?.id, selected?.kind, edits.layers.length, edits.tracks.length]);
  function scrub(e) {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const seek = (x) =>
      jump(
        clamp(
          Math.floor(((x - rect.left) / width) * meta.frames),
          0,
          meta.frames - 1,
        ),
        true,
      );
    seek(e.clientX);
    gesture(e, (dx, dy, event) => seek(event.clientX));
  }
  function setZoom(value) {
    const fraction = clamp((px - scroll.current.scrollLeft) / area, 0, 1);
    const z = clamp(value, 1, 20);
    zoomTo(z);
    requestAnimationFrame(() => {
      if (scroll.current)
        scroll.current.scrollLeft =
          (area * z * frame) / meta.frames - fraction * area;
    });
  }
  function layerRow(l) {
    const label = layerLabel(l, meta),
      sel = { kind: "layers", id: l.id };
    return (
      <div className="lane" data-lane={l.type} key={l.id}>
        <TrackHead
          api={api}
          sel={sel}
          icon={
            { text: "text", image: "image", video: "film", control: "layers" }[
              l.type
            ]
          }
          label={label}
          hidden={l.hidden}
        />
        <div className="lane-body" onPointerDown={scrub}>
          <Clip
            {...{ api, width, label, snap }}
            kind="layers"
            item={l}
            type={l.type}
            hidden={l.hidden}
          />
        </div>
      </div>
    );
  }
  return (
    <footer className="timeline" aria-label="Timeline" inert={!!api.busy}>
      <div className="timeline-actions">
        <div className="toolset">
          <Tool
            icon="undo"
            label="Hoàn tác"
            disabled={!history.canUndo}
            onClick={api.undo}
          />
          <Tool
            icon="redo"
            label="Làm lại"
            disabled={!history.canRedo}
            onClick={api.redo}
          />
        </div>
        <div className="toolset">
          <Tool icon="text" label="Thêm chữ" onClick={api.addText}>
            <span>Thêm chữ</span>
          </Tool>
          <Tool
            icon="cut"
            label="Tách clip tại vạch phát"
            disabled={!canCut}
            onClick={api.split}
          >
            <span>Tách</span>
          </Tool>
          <Tool
            icon="duplicate"
            label="Nhân đôi lớp"
            disabled={!item}
            onClick={api.duplicate}
          />
          <Tool
            icon="trash"
            label="Xóa mục đã chọn"
            disabled={!item && selected?.kind !== "captions"}
            onClick={() => api.remove(selected)}
          />
        </div>
        <div className="toolset">
          {api.hasMusic && (
            <Tool
              icon={edits.musicMuted ? "mute" : "music"}
              label={edits.musicMuted ? "Bật nhạc" : "Tắt nhạc"}
              aria-pressed={edits.musicMuted}
              onClick={() => patch({ musicMuted: !edits.musicMuted })}
            >
              <span>{edits.musicMuted ? "Bật nhạc" : "Tắt nhạc"}</span>
            </Tool>
          )}
          <Tool
            icon="snap"
            label="Hít vào điểm cắt (giữ Shift để bỏ qua)"
            aria-pressed={snap}
            onClick={() => snapTo(!snap)}
          />
        </div>
        <span className="spacer" />
        <div className="toolset range-tools">
          <button disabled={frame > to} onClick={() => patch({ from: frame })}>
            Đặt đầu
          </button>
          <button disabled={frame < from} onClick={() => patch({ to: frame })}>
            Đặt cuối
          </button>
          <Tool icon="range" label="Phát khoảng xuất" onClick={api.playRange} />
          {clipped && (
            <button onClick={() => patch({ from: 0, to: meta.frames - 1 })}>
              Toàn bộ
            </button>
          )}
        </div>
        <div className="toolset zoom-tools">
          <Tool
            icon="minus"
            label="Thu nhỏ timeline"
            disabled={zoom <= 1}
            onClick={() => setZoom(zoom / 1.5)}
          />
          <input
            type="range"
            min="1"
            max="20"
            step=".25"
            value={zoom}
            aria-label="Tỉ lệ timeline"
            onChange={(e) => setZoom(+e.target.value)}
          />
          <Tool
            icon="add"
            label="Phóng to timeline"
            disabled={zoom >= 20}
            onClick={() => setZoom(zoom * 1.5)}
          />
          <Tool
            icon={api.tall ? "shrink" : "expand"}
            label={api.tall ? "Thu gọn timeline" : "Mở rộng timeline"}
            onClick={() => api.setTall(!api.tall)}
          />
        </div>
      </div>
      <div className="track-scroll" ref={scroll}>
        <div
          className="lanes"
          style={{ "--length": width + "px", "--x": px + "px" }}
        >
          <div className="lane ruler">
            <div className="track-head" ref={head}>
              <code>
                {clipped
                  ? time(from, meta.fps) + " – " + time(to, meta.fps)
                  : "Timeline"}
              </code>
            </div>
            <div
              className="lane-body"
              onPointerDown={scrub}
              role="slider"
              aria-label="Vị trí phát"
              aria-valuemin={0}
              aria-valuemax={meta.frames - 1}
              aria-valuenow={frame}
              aria-valuetext={time(frame, meta.fps)}
              tabIndex={0}
            >
              <Ruler {...{ meta, width }} />
              <div className="needle-cap" />
            </div>
          </div>
          {[...edits.layers]
            .reverse()
            .filter((l) => l.type !== "control")
            .map(layerRow)}
          {!!api.words.length && !edits.captionsRemoved && (
            <div className="lane" data-lane="captions">
              <TrackHead
                api={api}
                sel={{ kind: "captions" }}
                icon="captions"
                label="Phụ đề"
                hidden={!edits.captions}
              />
              <div
                className={
                  "lane-body subtitles " + (!edits.captions ? "is-off" : "")
                }
                onPointerDown={(e) => {
                  api.select({ kind: "captions" }, false);
                  scrub(e);
                }}
              >
                {api.words.map((w, i) => (
                  <span
                    key={i}
                    style={{
                      left: (w.s * meta.fps * width) / meta.frames,
                      width: Math.max(
                        1,
                        ((w.e - w.s) * meta.fps * width) / meta.frames - 1,
                      ),
                    }}
                  >
                    {((w.e - w.s) * meta.fps * width) / meta.frames > 32
                      ? w.w
                      : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="lane main-lane" data-lane="clips">
            <TrackHead
              api={api}
              sel={mainSel}
              icon="film"
              label="Cảnh"
              hidden={edits.videoHidden}
              main
            />
            <div className="lane-body" onPointerDown={scrub}>
              {clips.map((c, i) => (
                <Clip
                  key={c.id}
                  {...{ api, width, snap }}
                  peers={clips}
                  kind="clips"
                  item={c}
                  type="scene"
                  hidden={c.hidden || edits.videoHidden}
                  label={
                    pad(i + 1) +
                    "  " +
                    meta.shots.find((s) => s.id === c.sourceId).name
                  }
                />
              ))}
              {!clips.length && (
                <span className="empty-lane">
                  Chọn một cảnh nguồn trong thư viện
                </span>
              )}
            </div>
          </div>
          {[...edits.layers]
            .reverse()
            .filter((l) => l.type === "control")
            .map(layerRow)}
          {edits.tracks.map((t) => {
            const src = meta.audio.find((a) => a.id === t.sourceId);
            const hidden = isMuted(t, src, edits);
            const role = audioRole(src, t);
            const label = roles[role];
            return (
              <div className="lane" data-lane={role} key={t.id}>
                <TrackHead
                  api={api}
                  sel={{ kind: "tracks", id: t.id }}
                  icon={role === "music" ? "music" : "wave"}
                  label={label}
                  hidden={hidden}
                  audio
                />
                <div className="lane-body" onPointerDown={scrub}>
                  <Clip
                    {...{ api, width, snap, hidden }}
                    kind="tracks"
                    item={t}
                    type={"audio " + role}
                    source={src}
                    label={label + " · " + (src.name ?? src.id)}
                  />
                </div>
              </div>
            );
          })}
          {clipped && (
            <>
              <div
                className="out-area"
                style={{
                  left: "var(--head)",
                  width: (from * width) / meta.frames,
                }}
              />
              <div
                className="out-area"
                style={{
                  right: 0,
                  width: ((meta.frames - to - 1) * width) / meta.frames,
                }}
              />
            </>
          )}
          <div className="needle" />
        </div>
      </div>
    </footer>
  );
}
