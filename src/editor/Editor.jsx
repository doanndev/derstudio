import React, { useState, useEffect, useRef, useMemo } from "react";
import { Thumbnails } from "./Thumbnails";
import { Resize, usePanes } from "./Panes";
import { ExportDialog } from "./ExportDialog";
import { Player } from "@remotion/player";

import { Timeline } from "./Timeline";
import { Inspector } from "./Inspector";
import { Library } from "./Library";
import { Icon, Tool } from "./Icon";
import { useHistory, gesture, time } from "./history";
import {
  extendTimeline,
  captionWords,
  rippleDelete,
  clipsFor,
  clamp,
  uid,
  audioSettings,
  audioRole,
  contains,
  textLayer,
  overlay,
  splitItem,
  placeScene,
  editItem,
  itemFor,
  dropItem,
  sequence,
  endOf,
} from "../../engine/derstu/timeline.mjs";

const same = (a, b) => a?.kind === b?.kind && a?.id === b?.id;
const clipSelection = (clips, f) => {
  const c = clips.find((c) => contains(c, f));
  return c ? { kind: "clips", id: c.id } : null;
};

/** @param {{initial: any, runtime: {Movie: any, CanvasTools: any}, transport?: import("../browser/workspace").Workspace["transport"] | null}} props */
export default function Editor({
  initial,
  runtime: { Movie, CanvasTools },
  transport = null,
}) {
  const { fps } = initial;
  const [thumbs, setThumbs] = useState({});
  const [exporting, setExporting] = useState(false);
  const panes = usePanes();
  const opener = useRef(null);
  function closeExport() {
    setExporting(false);
    requestAnimationFrame(() => opener.current?.focus());
  }
  function openExport() {
    pause();
    opener.current = document.activeElement;
    setExporting(true);
  }

  const [data, setData] = useState(initial);
  const [first] = useState(() => ({
    ...initial.edits,
    clips: clipsFor(initial, initial.edits),
  }));
  const history = useHistory(first, clipSelection(first.clips, first.from));
  const { edits, commit } = history;
  const frames = edits.timelineFrames ?? initial.frames;
  const meta = useMemo(() => ({ ...data, frames }), [data, frames]);
  const words = useMemo(
    () => captionWords(meta, edits),
    [meta, edits.text, edits.captionTimings],
  );
  const [frame, seek] = useState(first.from);
  const { selected, choose } = history;
  const [busy, wait] = useState(""),
    [notice, say] = useState(null);
  const [panel, setPanel] = useState(null),
    [tab, setTab] = useState("clips");
  const [playing, playState] = useState(false),
    [tall, setTall] = useState(false);
  const [full, setFull] = useState(false);
  const pendingSeek = useRef(null);
  const player = useRef(null),
    stopAt = useRef(null),
    textInput = useRef(null),
    preview = useRef(null);
  const item = itemFor(edits, selected);
  const current = edits.clips.find((c) => contains(c, frame));
  const hasMusic = edits.tracks.some(
    (t) =>
      audioRole(
        meta.audio.find((a) => a.id === t.sourceId),
        t,
      ) === "music",
  );
  const resources = useMemo(
    () => ({ audio: meta.audio, media: meta.media }),
    [meta],
  );
  const inputProps = useMemo(
    () => ({
      edits,
      quality: 0,
      scale: Math.min(
        1,
        Math.max(0.5, 960 / Math.max(meta.width, meta.height)),
      ),
      resources,
    }),
    [edits, resources],
  );
  const patch = (props, group) => commit({ ...edits, ...props }, group);
  const update = (props, key) => {
    if (item && Object.keys(props).some((k) => item[k] !== props[k]))
      commit(editItem(edits, selected, props), key && item.id + "-" + key);
  };
  const inform = (msg, error = false) => say({ msg, error });
  function pause() {
    stopAt.current = null;
    player.current?.pause();
  }
  function jump(f, follow = false) {
    const next = clamp(Math.round(f), 0, frames - 1);
    pause();
    player.current?.seekTo(next);
    seek(next);
    if (follow && (!selected || selected.kind === "clips"))
      choose(clipSelection(edits.clips, next));
  }
  function select(s, go = true, open = true) {
    if (document.activeElement?.matches("input,textarea,select"))
      document.activeElement.blur();
    const target = itemFor(edits, s);
    pause();
    choose(s);
    if (go && target && !contains(target, frame)) jump(target.start);
    if (open) setPanel("inspector");
  }
  function playRange() {
    jump(edits.from);
    stopAt.current = edits.to;
    player.current.play();
  }
  useEffect(() => {
    const p = player.current;
    const sync = (e) => {
      const f = e.detail.frame,
        limit = stopAt.current;
      if (limit !== null && f > limit) {
        jump(limit);
        return;
      }
      seek(clamp(f, 0, frames - 1));
    };
    const start = () => playState(true);
    const stop = () => {
      playState(false);
      stopAt.current = null;
    };
    const listeners = {
      frameupdate: sync,
      play: start,
      pause: stop,
      ended: stop,
    };
    for (const [event, cb] of Object.entries(listeners))
      p.addEventListener(event, cb);
    return () => {
      for (const [event, cb] of Object.entries(listeners))
        p.removeEventListener(event, cb);
    };
  }, [frames]);
  useEffect(() => {
    if (pendingSeek.current !== null) {
      jump(pendingSeek.current);
      pendingSeek.current = null;
    } else if (frame >= frames) jump(frames - 1);
  }, [frames]);
  useEffect(() => {
    if (!playing || selected?.kind !== "clips" || !current) return;
    if (current.id !== selected.id) choose({ kind: "clips", id: current.id });
    const el = document.querySelector('[data-scene="' + current.id + '"]');
    if (el) el.scrollIntoView({ block: "nearest" });
  }, [playing, current?.id]);
  useEffect(() => {
    if (
      selected &&
      (selected.kind === "captions" ? edits.captionsRemoved : !item)
    )
      choose(clipSelection(edits.clips, frame));
  }, [edits, selected]);
  useEffect(() => {
    if (!notice || notice.error) return;
    const t = setTimeout(() => say(null), 2700);
    return () => clearTimeout(t);
  }, [notice]);
  function toggle(sel) {
    if (sel.kind === "captions") return patch({ captions: !edits.captions });
    const target = itemFor(edits, sel);
    if (!target) return;
    if (sel.kind === "tracks") {
      const source = meta.audio.find((a) => a.id === target.sourceId);
      if (edits.musicMuted && audioRole(source, target) === "music") {
        const tracks = edits.tracks.map((t) =>
          audioRole(
            meta.audio.find((a) => a.id === t.sourceId),
            t,
          ) === "music"
            ? { ...t, muted: t.id !== target.id }
            : t,
        );
        return patch({ musicMuted: false, tracks });
      }
      return commit(editItem(edits, sel, { muted: !target.muted }));
    }
    commit(editItem(edits, sel, { hidden: !target.hidden }));
  }
  function remove(sel) {
    if (!sel) return;
    const next = dropItem(edits, sel);
    if (next === edits) return;
    pause();
    commit(next);
    if (same(sel, selected)) choose(null);
    inform(
      sel.kind === "clips"
        ? "Đã xóa clip, giữ nguyên mốc các lớp còn lại."
        : "Đã xóa lớp.",
    );
  }
  function ripple() {
    if (selected?.kind !== "clips" || !item) return;
    const next = rippleDelete(meta, edits, item);
    if (next === edits)
      return inform("Giữ lại ít nhất một khung hình trên timeline.");
    if (next.tracks.length > 512 || next.layers.length > 512)
      return inform("Quá nhiều lớp để tách thêm.", true);
    const at = Math.min(item.start, next.timelineFrames - 1);
    jump(at);
    commit(next);
    choose(clipSelection(next.clips, at));
    inform(
      "Đã cắt " +
        (item.duration / fps).toFixed(2) +
        " giây trên tất cả các lớp.",
    );
  }
  function openCaptions() {
    patch({ captions: true, captionsRemoved: false });
    select({ kind: "captions" });
  }
  function editText(layer) {
    if (layer.type !== "text") return;
    select({ kind: "layers", id: layer.id }, false);
    requestAnimationFrame(() => {
      textInput.current?.focus();
      textInput.current?.select();
    });
  }
  function addText() {
    const l = textLayer(meta, frame);
    patch({ layers: [...edits.layers, l] });
    editText(l);
  }
  function restoreLayer(source) {
    const l = { ...source, hidden: false, id: uid("layer") };
    patch({ layers: [...edits.layers, l] });
    select({ kind: "layers", id: l.id }, false);
    jump(l.start);
  }
  function drag(e, l) {
    if (e.button !== 0) return;
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    const sel = { kind: "layers", id: l.id };
    const group = Symbol("canvas");
    select(sel, false, false);
    gesture(
      e,
      (dx, dy, event) => {
        const move = (v, d, size) => {
          const p = clamp(v + (d * 100) / size, 0, 100);
          return Math.abs(p - 50) < 1 && !event.shiftKey
            ? 50
            : Math.round(p * 10) / 10;
        };
        commit(
          editItem(edits, sel, {
            x: move(l.x, dx, rect.width),
            y: move(l.y, dy, rect.height),
          }),
          group,
        );
      },
      (cancel) => {
        if (cancel) commit(edits, group);
      },
    );
  }
  function transform(e, l, mode) {
    if (e.button !== 0 || busy) return;
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2,
      y = e.clientY - rect.top - rect.height / 2;
    const radius = Math.max(1, Math.hypot(x, y)),
      angle = Math.atan2(y, x);
    const group = Symbol(mode),
      sel = { kind: "layers", id: l.id };
    pause();
    gesture(
      e,
      (dx, dy, event) => {
        let patch;
        if (mode === "angle") {
          const delta = ((Math.atan2(y + dy, x + dx) - angle) * 180) / Math.PI;
          const step = event.shiftKey ? 15 : 1;
          const rotation =
            ((Math.round((l.rotation + delta) / step) * step + 540) % 360) -
            180;
          patch = { rotation };
        } else {
          const ratio = Math.hypot(x + dx, y + dy) / radius;
          const width = clamp(
            Math.round(l.width * ratio * 10) / 10,
            1,
            l.type === "text" ? 100 : 300,
          );
          patch =
            l.type === "text"
              ? { width, size: clamp(Math.round(l.size * ratio), 1, 1000) }
              : { width };
        }
        commit(editItem(edits, sel, patch), group);
      },
      (cancelled) => {
        if (cancelled) commit(edits, group);
      },
    );
  }
  function append(c) {
    const start = edits.clips.length ? endOf(edits.clips.at(-1)) : 0;
    const stop = start + c.duration;
    if (!Number.isSafeInteger(stop)) return inform("Timeline quá dài.", true);
    const extended = extendTimeline(meta, edits, stop);
    commit({ ...extended, clips: [...edits.clips, { ...c, start }] });
    if (stop > frames) pendingSeek.current = start;
    else jump(start);
    select({ kind: "clips", id: c.id }, false);
    inform("Đã nối cảnh vào cuối hàng hình.");
  }
  function addSource(shot) {
    const c = placeScene(meta, edits.clips, shot.id, frame);
    if (!c)
      return append(
        placeScene({ ...meta, frames: shot.duration }, [], shot.id, 0),
      );
    patch({ clips: sequence([...edits.clips, c]) });
    select({ kind: "clips", id: c.id }, false);
  }
  function addMedia(assets) {
    const layers = edits.layers.slice(),
      tracks = edits.tracks.slice();
    let chosen;
    for (const a of assets) {
      if (a.kind === "image" || a.kind === "video") {
        const l = overlay(meta, a, frame);
        layers.push(l);
        chosen = { kind: "layers", id: l.id };
      } else {
        const id = uid("sound");
        const duration = clamp(a.duration ?? frames, 1, frames - frame);
        const t = {
          ...audioSettings(a, frames, tracks.length),
          id,
          start: frame,
          duration,
          muted: false,
          fadeIn: Math.min(a.fadeIn ?? 0, duration),
          fadeOut: Math.min(a.fadeOut ?? 0, duration),
        };
        tracks.push(t);
        chosen ??= { kind: "tracks", id };
      }
    }
    patch({ layers, tracks });
    select(chosen, false);
  }
  async function addFiles(files, role) {
    if (busy) return;
    pause();
    say(null);
    wait("Đang nhập…");
    const assets = [];
    try {
      for (const file of files) {
        if (transport) {
          assets.push(...(await transport.addMedia(file, role)));
          continue;
        }
        const params = new URLSearchParams({ name: file.name, role });
        const r = await fetch("media?" + params, {
          method: "POST",
          headers: { "X-Derstu": "1" },
          body: file,
        });
        if (!r.ok) throw Error(await r.text());
        assets.push(...(await r.json()));
      }
    } catch (error) {
      inform(error.message, true);
    } finally {
      if (assets.length) {
        setData((m) => ({
          ...m,
          media: [...m.media, ...assets],
          audio: [...m.audio, ...assets.filter((a) => a.kind === "audio")],
        }));
        addMedia(assets);
      }
      wait("");
    }
  }
  function split() {
    if (!item) return;
    const parts = splitItem(item, frame);
    if (!parts) return inform("Đặt vạch phát bên trong clip để tách.");
    pause();
    const list = edits[selected.kind].flatMap((l) => (item === l ? parts : l));
    patch({ [selected.kind]: list });
    choose({ kind: selected.kind, id: parts[1].id });
  }
  function duplicate() {
    if (!item) return;
    const kind = selected.kind;
    const copy = { ...item, id: uid("copy") };
    const list = edits[kind];
    if (kind === "clips") {
      const at = contains(item, frame) ? endOf(item) : frame;
      if (
        at + item.duration > frames ||
        list.some((c) => at < endOf(c) && at + item.duration > c.start)
      )
        return append(copy);
      copy.start = at;
    } else if (kind === "layers" && item.type !== "control") {
      copy.y = clamp(item.y + (item.y < 85 ? 6 : -6), 0, 100);
    } else if (endOf(item) + item.duration <= frames) copy.start = endOf(item);
    const result = [...list, copy];
    patch({ [kind]: kind === "clips" ? sequence(result) : result });
    select({ kind, id: copy.id }, false);
    jump(copy.start);
  }
  function undo() {
    pause();
    say(null);
    history.undo();
  }
  function redo() {
    pause();
    say(null);
    history.redo();
  }
  async function download(action, options) {
    if (busy) return;
    pause();
    say(null);
    const save = action === "save";
    if (!save) setDuration((options.to - options.from + 1) / fps);
    wait(save ? "Đang lưu…" : "Đang xuất…");
    let finished = false;
    const timer =
      save || transport
        ? null
        : setInterval(async () => {
            try {
              const r = await fetch("status");
              const status = await r.text();
              if (r.ok && !finished) wait("Đang xuất · " + status);
            } catch {}
          }, 1200);
    try {
      let blob;
      if (transport) {
        blob = save
          ? await transport.save(edits)
          : await transport.export(edits, options, resources, (percent) =>
              wait("Đang xuất · " + percent + "%"),
            );
      } else {
        const endpoint = options?.quality
          ? "export?quality=" + options.quality
          : action;
        const r = await fetch(endpoint, {
          method: "POST",
          headers: { "X-Derstu": "1" },
          body: JSON.stringify(
            save ? edits : { ...edits, from: options.from, to: options.to },
          ),
        });
        if (!r.ok) throw Error(await r.text());
        blob = await r.blob();
      }
      const a = document.createElement("a");
      a.download = save ? meta.id + ".derstu" : options.name;
      a.href = URL.createObjectURL(blob);
      a.click();
      if (save) history.markSaved(edits);
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      inform("Đã tải " + a.download);
    } catch (e) {
      inform(e.message, true);
    } finally {
      finished = true;
      clearInterval(timer);
      wait("");
    }
  }
  useEffect(() => {
    const handler = (e) => {
      if (e.altKey || e.isComposing || exporting || busy) return;
      const key = e.key.toLowerCase(),
        cmd = e.metaKey || e.ctrlKey;
      if (cmd && key === "e") {
        e.preventDefault();
        openExport();
        return;
      }
      if (cmd && key === "s") {
        e.preventDefault();
        download("save");
        return;
      }
      if (key === "escape") {
        setPanel(null);
        say(null);
        setFull(false);
        return;
      }
      if (
        busy ||
        e.target.closest("textarea,input,select,[contenteditable=true]") ||
        (key === " " && e.target.closest("button,a"))
      )
        return;
      if (cmd && key === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (cmd && key === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (cmd && key === "d") {
        e.preventDefault();
        duplicate();
        return;
      }
      if (cmd || (e.repeat && !["arrowleft", "arrowright"].includes(key)))
        return;
      if (e.shiftKey && (key === "delete" || key === "backspace")) {
        e.preventDefault();
        ripple();
        return;
      }
      const actions = {
        " ": () => player.current.toggle(),
        arrowleft: () => jump(frame - (e.shiftKey ? fps : 1), true),
        arrowright: () => jump(frame + (e.shiftKey ? fps : 1), true),
        home: () => jump(0, true),
        end: () => jump(frames - 1, true),
        t: addText,
        s: split,
        backspace: () => remove(selected),
        delete: () => remove(selected),
      };
      if (Object.hasOwn(actions, key)) {
        e.preventDefault();
        actions[key]();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  const api = {
    thumbs,
    meta,
    edits,
    words,
    ripple,
    extend: (n) => commit(extendTimeline(meta, edits, n)),
    frame,
    selected,
    item,
    current,
    playing,
    busy,
    history,
    patch,
    commit,
    update,
    select,
    jump,
    playRange,
    addText,
    editText,
    addSource,
    restoreLayer,
    addMedia,
    addFiles,
    split,
    remove,
    toggle,
    undo,
    redo,
    duplicate,
    openCaptions,
    hasMusic,
    textInput,
    setPanel,
    tab,
    setTab,
    tall,
    setTall,
  };
  const [duration, setDuration] = useState(0);
  const tools =
    playing || full
      ? null
      : {
          drag,
          transform,
          edit: editText,
          selected: selected?.kind === "layers" ? selected.id : null,
        };
  return (
    <div
      className={
        "studio-editor" + (tall ? " tall" : "") + (full ? " fullscreen" : "")
      }
      style={{
        "--lib-size": panes.library && panes.library + "px",
        "--props-size": panes.inspector && panes.inspector + "px",
        "--timeline-size": panes.timeline && panes.timeline + "dvh",
      }}
      data-panel={panel}
    >
      <a href="#workspace" className="skip">
        Chuyển đến bàn dựng
      </a>
      <header inert={!!busy}>
        <a className="logo" href="/">
          Derstu
        </a>
        <small>STUDIO</small>
        <strong title={meta.title}>
          {meta.title}
          {history.dirty && (
            <span className="dirty" title="Chưa lưu">
              {" "}
              *
            </span>
          )}
        </strong>
        <span className="spacer" />
        <a className="tool" href="/" aria-label="Mở tệp">
          <Icon name="folder" />
          <span>Mở tệp</span>
        </a>
        <Tool
          icon="save"
          label="Lưu .derstu"
          disabled={!!busy}
          onClick={() => download("save")}
        >
          <span>Lưu .derstu</span>
        </Tool>
        <Tool
          className="primary"
          icon="export"
          label="Xuất MP4"
          disabled={!!busy}
          onClick={openExport}
        >
          <span>Xuất MP4</span>
        </Tool>
      </header>
      <div className="mobile-tools phone-only" inert={!!busy}>
        <Tool
          icon="folder"
          label="Thư viện"
          aria-pressed={panel === "library"}
          onClick={() => setPanel(panel === "library" ? null : "library")}
        >
          Thư viện
        </Tool>
        <Tool icon="text" label="Chèn văn bản" onClick={addText}>
          Chữ
        </Tool>
        <Tool
          icon="sliders"
          label="Thuộc tính"
          aria-pressed={panel === "inspector"}
          onClick={() => setPanel(panel === "inspector" ? null : "inspector")}
        >
          Thuộc tính
        </Tool>
      </div>
      <main id="workspace" tabIndex={-1} className="workspace" inert={!!busy}>
        <Library api={api} />
        <Resize pane="library" />
        <Resize pane="inspector" />
        {!tall && <Resize pane="timeline" />}
        <section className="stage" ref={preview}>
          <div
            className="monitor"
            data-format={meta.width >= meta.height ? "wide" : "portrait"}
            style={{ "--ratio": meta.width / meta.height }}
          >
            <span className="badge">
              <i />
              Xem trước
            </span>
            <div className="player-box">
              <CanvasTools.Provider value={tools}>
                <Player
                  ref={player}
                  component={Movie}
                  inputProps={inputProps}
                  durationInFrames={frames}
                  compositionWidth={meta.width}
                  compositionHeight={meta.height}
                  fps={fps}
                  initialFrame={Math.min(first.from, frames - 1)}
                  clickToPlay
                  doubleClickToFullscreen={false}
                  spaceKeyToPlayOrPause={false}
                  controls={false}
                  style={{ width: "100%", height: "100%" }}
                />
              </CanvasTools.Provider>
            </div>
          </div>
          <div className="transport">
            <code>
              {time(frame, fps)} <span>/ {time(frames, fps)}</span>
            </code>
            <div className="row">
              <Tool
                icon="back"
                label="Khung trước"
                disabled={!frame}
                onClick={() => jump(frame - 1, true)}
              />
              <Tool
                icon={playing ? "pause" : "play"}
                label={playing ? "Tạm dừng" : "Phát"}
                onClick={() => player.current.toggle()}
              />
              <Tool
                icon="next"
                label="Khung sau"
                disabled={frame === frames - 1}
                onClick={() => jump(frame + 1, true)}
              />
            </div>
            <div className="row">
              <span className="spec">
                {meta.width} × {meta.height} · {fps} fps
              </span>
              <Tool
                icon={full ? "shrink" : "expand"}
                label={full ? "Thoát toàn màn hình" : "Phóng to bản xem"}
                onClick={() => setFull(!full)}
              />
            </div>
          </div>
        </section>
        <Inspector api={api} />
      </main>
      <Timeline api={api} />
      <Thumbnails initial={initial} Movie={Movie} onFrame={setThumbs} />
      {exporting && (
        <ExportDialog
          browser={Boolean(transport)}
          meta={meta}
          edits={edits}
          close={closeExport}
          submit={(options) => {
            closeExport();
            download("export", options);
          }}
        />
      )}
      {(notice || busy) && (
        <div
          className={"notice" + (notice?.error ? " error" : "")}
          role={notice?.error ? "alert" : "status"}
        >
          {busy ? (
            <>
              <span className="spinner" />
              {busy}
              {busy.includes("xuất") && " · " + duration.toFixed(2) + " s"}
            </>
          ) : (
            <>
              <span>{notice.msg}</span>
              <Tool
                icon="close"
                label="Đóng thông báo"
                onClick={() => say(null)}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
