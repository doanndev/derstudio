import React, { useRef, useEffect } from "react";
import { Numeric, Slider, Control, Properties } from "./Controls";
import { Tool, Icon } from "./Icon";
import { roles, time } from "./history";
import {
  adjustItem,
  bounds,
  contains,
  endOf,
  reorderClips,
  audioRole,
  isMuted,
  resizeAudio,
} from "../../engine/derstu/timeline.mjs";

function Timing({ api, item }) {
  const { edits, meta, selected, update, jump } = api;
  const isClip = selected.kind === "clips",
    neighbors = isClip ? edits.clips : [];
  const i = neighbors.findIndex((c) => c.id === item.id);
  const { min, max } = bounds(item, meta, neighbors);
  const next = i >= 0 ? (neighbors[i + 1]?.start ?? meta.frames) : meta.frames;
  function change(mode, delta) {
    const result = adjustItem(item, mode, delta, meta, neighbors);
    update(result);
    if (!contains(result, api.frame) || mode === "move") jump(result.start);
  }
  return (
    <div className="timing">
      <Numeric
        label="Bắt đầu"
        unit="f"
        value={item.start}
        min={min}
        max={next - item.duration}
        set={(n) => change("move", n - item.start)}
      />
      <Numeric
        label="Độ dài"
        unit="f"
        min={1}
        max={max - item.start}
        value={item.duration}
        set={(n) => change("right", n - item.duration)}
      />
      <small>
        {time(item.start, meta.fps)} – {time(endOf(item) - 1, meta.fps)} ·{" "}
        {Math.round((item.duration / meta.fps) * 100) / 100} giây
      </small>
    </div>
  );
}
function Transform({ item, update }) {
  return (
    <>
      <h4>Vị trí và kích thước</h4>
      <div className="pair">
        {["x", "y"].map((k) => (
          <Numeric
            key={k}
            label={k.toUpperCase()}
            min={0}
            max={100}
            step={0.1}
            value={item[k]}
            unit="%"
            set={(v) => update({ [k]: v }, k)}
          />
        ))}
      </div>
      <Slider
        label="Chiều rộng"
        value={item.width}
        min={1}
        max={item.type === "text" ? 100 : 300}
        set={(width) => update({ width }, "width")}
      />
      <Slider
        label="Góc xoay"
        value={item.rotation}
        min={-180}
        max={180}
        unit="°"
        set={(rotation) => update({ rotation }, "angle")}
      />
      <Slider
        label="Độ hiện"
        value={item.opacity}
        set={(opacity) => update({ opacity }, "opacity")}
      />
    </>
  );
}
function Font({ meta, item, onChange }) {
  const fonts = [
    ...new Set(
      [
        item.font,
        meta.style.font,
        "Arial",
        "Helvetica",
        "Georgia",
        "Times New Roman",
        "Courier New",
        "Verdana",
      ].filter(Boolean),
    ),
  ];
  return (
    <>
      <div className="font-row">
        <label className="field">
          Phông chữ
          <select
            aria-label="Phông chữ"
            value={item.font}
            onChange={(e) => onChange({ font: e.target.value })}
          >
            {fonts.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <Numeric
          label="Cỡ chữ"
          value={item.size}
          min={1}
          max={1000}
          unit="px"
          set={(size) => onChange({ size }, "size")}
        />
      </div>
      <Control
        field={{ type: "color", label: "Màu chữ" }}
        value={item.color}
        set={(color) => onChange({ color }, "color")}
      />
    </>
  );
}
function TextPanel({ api, item }) {
  const { update, meta } = api;
  return (
    <>
      <label className="field">
        Nội dung
        <textarea
          ref={api.textInput}
          aria-label="Nội dung chữ"
          maxLength={1000}
          rows={3}
          value={item.text}
          onChange={(e) => update({ text: e.target.value }, "typing")}
        />
      </label>
      <Font item={item} onChange={update} meta={meta} />
      <div className="inline-options">
        <button
          title="In đậm"
          aria-label="In đậm"
          aria-pressed={item.bold}
          onClick={() => update({ bold: !item.bold })}
        >
          <b>B</b>
        </button>
        <button
          title="In nghiêng"
          aria-label="In nghiêng"
          aria-pressed={item.italic}
          onClick={() => update({ italic: !item.italic })}
        >
          <i>I</i>
        </button>
        <span className="spacer" />
        {["left", "center", "right"].map((a, i) => (
          <button
            key={a}
            aria-pressed={item.align === a}
            onClick={() => update({ align: a })}
          >
            {["Trái", "Giữa", "Phải"][i]}
          </button>
        ))}
      </div>
      <div className="row">
        <Control
          field={{ label: "Bóng chữ", type: "boolean" }}
          value={item.shadow}
          set={(shadow) => update({ shadow })}
        />
        <Control
          field={{ label: "Nền chữ", type: "boolean" }}
          value={item.background}
          set={(background) => update({ background })}
        />
      </div>
      {item.background && (
        <Control
          field={{ label: "Màu nền", type: "color" }}
          value={item.backgroundColor}
          set={(backgroundColor) => update({ backgroundColor }, "bg")}
        />
      )}
    </>
  );
}
function ClipPanel({ api, item }) {
  const { edits, meta, patch, update, jump } = api;
  const shot = meta.shots.find((s) => s.id === item.sourceId);
  const i = edits.clips.indexOf(item);
  function move(delta) {
    const clips = reorderClips(edits.clips, i, i + delta);
    patch({ clips });
    jump(clips[i + delta].start);
  }
  return (
    <>
      <strong className="title-long">{shot.name}</strong>
      <div className="row">
        <Tool
          icon="left"
          label="Chuyển cảnh lên trước"
          disabled={!i}
          onClick={() => move(-1)}
        >
          Trước
        </Tool>
        <Tool
          icon="right"
          label="Chuyển cảnh ra sau"
          disabled={i === edits.clips.length - 1}
          onClick={() => move(1)}
        >
          Sau
        </Tool>
      </div>
      <Timing api={api} item={item} />
      <Tool
        icon="cut"
        className="full"
        label="Xóa và dồn tất cả các lớp"
        disabled={item.duration === meta.frames}
        onClick={api.ripple}
      >
        Xóa và dồn tất cả lớp
      </Tool>
      <h4>
        Hình ảnh
        <button onClick={() => update({ zoom: 100, light: 100 })}>
          Đặt lại
        </button>
      </h4>
      <Slider
        label="Thu phóng"
        min={100}
        max={180}
        value={item.zoom}
        set={(zoom) => update({ zoom }, "zoom")}
      />
      <Slider
        label="Độ sáng"
        min={25}
        max={175}
        value={item.light}
        set={(light) => update({ light }, "light")}
      />
      <Properties {...{ shot, edits, patch, meta }} />
    </>
  );
}
function AudioPanel({ api, item }) {
  const { meta, edits, update, patch } = api;
  const src = meta.audio.find((a) => a.id === item.sourceId);
  const role = audioRole(src, item);
  const groupMuted = role === "music" && edits.musicMuted;
  const muted = isMuted(item, src, edits);
  return (
    <>
      <strong className="title-long">
        {src.name ?? src.src.split("/").pop()}
      </strong>
      {audioRole(src) !== "mix" && (
        <label className="field">
          Loại âm thanh
          <select
            aria-label="Loại âm thanh"
            value={role}
            onChange={(e) => update({ role: e.target.value })}
          >
            {Object.entries(roles)
              .filter(([key]) => key !== "mix")
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </label>
      )}
      <button
        className="full"
        onClick={() =>
          groupMuted
            ? patch({ musicMuted: false })
            : update({ muted: !item.muted })
        }
      >
        <Icon name={muted ? "mute" : "volume"} />
        {groupMuted
          ? "Bật lại nhóm nhạc"
          : muted
            ? "Bật tiếng lớp này"
            : "Tắt tiếng lớp này"}
      </button>
      {role === "mix" && (
        <p className="info">
          Tệp chỉ có bản phối chung. Cần các nguồn tiếng riêng để tắt nhạc và
          giữ lời.
        </p>
      )}
      <Slider
        label="Âm lượng lớp"
        value={item.volume}
        set={(volume) => update({ volume }, "volume")}
      />
      <Timing api={api} item={item} />
      <Control
        field={{ type: "boolean", label: "Lặp lại" }}
        value={item.loop}
        set={(loop) => update({ loop })}
      />
      <Numeric
        label="Bỏ đầu nguồn"
        value={item.trim}
        max={Math.max(0, (src.sourceFrames ?? Number.MAX_SAFE_INTEGER) - 1)}
        unit="f"
        set={(trim) => update({ trim })}
      />
      <Numeric
        label="Vị trí cắt"
        value={item.offset}
        max={Number.MAX_SAFE_INTEGER}
        unit="f"
        set={(offset) => update(resizeAudio({ ...item, offset, fadeHead: 0 }))}
      />
      <h4>Chuyển âm</h4>
      {["fadeIn", "fadeOut"].map((key, i) => (
        <Slider
          key={key}
          label={i ? "Nhỏ dần" : "Lớn dần"}
          unit="f"
          value={item[key]}
          max={Math.max(item.duration, item[key])}
          set={(v) =>
            update(
              resizeAudio({ ...item, [key]: v, fadeHead: 0, fadeTail: 0 }),
              key,
            )
          }
        />
      ))}
    </>
  );
}
function CaptionsPanel({ api }) {
  const { meta, edits, patch, frame, jump } = api;
  const { words } = api;
  const [picked, pick] = React.useState(null);
  const current = words.findLastIndex((w) => w.s * meta.fps <= frame);
  const active =
    picked?.frame === frame && words[picked.i]
      ? picked.i
      : Math.max(0, current);
  const cue = words[active];
  const duration = meta.frames / meta.fps;
  const firstFrame = (s) => Math.min(meta.frames - 1, Math.ceil(s * meta.fps));
  function focus(i, s) {
    const at = firstFrame(s);
    pick({ i, frame: at });
    jump(at);
  }
  function retime(key, value) {
    // A cut can remove words. Keep their original text indices for save/reopen.
    const timings = words.map(({ s, e, index }) => ({ s, e, index }));
    const start = words[active - 1]?.e ?? 0;
    const end = words[active + 1]?.s ?? duration;
    const t = timings[active];
    if (key === "s")
      t.s = Math.min(t.e, end, Math.max(Math.min(start, t.s), value));
    else t.e = Math.max(t.s, Math.min(Math.max(t.e, end), value));
    if (cue[key] === t[key]) return;
    patch({ captionTimings: timings });
    focus(active, t.s);
  }
  const marker = useRef(null);
  useEffect(() => {
    if (
      !marker.current ||
      marker.current.parentElement.contains(document.activeElement)
    )
      return;
    const el = marker.current,
      box = el.parentElement;
    box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2;
  }, [active]);
  return (
    <>
      <Font meta={meta} item={edits} onChange={patch} />
      <Slider
        label="Vị trí dọc"
        min={0}
        max={100}
        step={0.1}
        value={edits.y}
        set={(y) => patch({ y }, "caption-y")}
      />
      <h4>Lời và mốc thời gian</h4>
      {cue && (
        <div key={cue.index}>
          <Numeric
            label="Bắt đầu phụ đề"
            unit="s"
            value={cue.s}
            step={0.001}
            max={duration}
            set={(v) => retime("s", v)}
          />
          <Numeric
            label="Kết thúc phụ đề"
            unit="s"
            value={cue.e}
            step={0.001}
            max={duration}
            set={(v) => retime("e", v)}
          />
        </div>
      )}
      <div className="captions-list">
        {api.words.map((w, i) => {
          const f = firstFrame(w.s);
          return (
            <div
              key={i}
              ref={i === active ? marker : null}
              className={"line " + (i === active ? "current" : "")}
            >
              <button onClick={() => focus(i, w.s)}>{time(f, meta.fps)}</button>
              <input
                aria-label={"Phụ đề " + (i + 1)}
                onFocus={() => focus(i, w.s)}
                value={w.w}
                maxLength={1000}
                onChange={(e) =>
                  patch(
                    {
                      text: edits.text.map((v, j) =>
                        w.index === j ? e.target.value : v,
                      ),
                    },
                    "word" + w.index,
                  )
                }
              />
              {w.p}
            </div>
          );
        })}
      </div>
    </>
  );
}
function ProjectPanel({ api }) {
  const { edits, meta, patch } = api;
  return (
    <>
      <strong className="title-long">{meta.name}</strong>
      <dl>
        <dt>Độ phân giải</dt>
        <dd>
          {meta.width} × {meta.height}
        </dd>
        <dt>Tốc độ</dt>
        <dd>{meta.fps} fps</dd>
        <dt>Thời lượng</dt>
        <dd>{time(meta.frames, meta.fps)}</dd>
      </dl>
      <Numeric
        label="Kéo dài đến"
        unit="f"
        value={meta.frames}
        min={meta.frames}
        max={Number.MAX_SAFE_INTEGER}
        set={api.extend}
      />
      <Slider
        label="Âm lượng tổng"
        value={edits.volume}
        set={(volume) => patch({ volume }, "master")}
      />
      {api.hasMusic && (
        <Control
          field={{ type: "boolean", label: "Tắt nhạc nền" }}
          value={edits.musicMuted}
          set={(musicMuted) => patch({ musicMuted })}
        />
      )}
      {!!meta.words.length && (
        <button className="full" onClick={api.openCaptions}>
          <Icon name="captions" />
          {edits.captionsRemoved ? "Khôi phục phụ đề" : "Sửa phụ đề"}
        </button>
      )}
      <h4>Phím tắt</h4>
      <dl>
        {[
          ["Phát / Dừng", "Space"],
          ["Tua một khung", "← →"],
          ["Thêm chữ", "T"],
          ["Tách clip", "S"],
          ["Xóa lớp", "Delete"],
          ["Xóa và dồn", "Shift Delete"],
          ["Hoàn tác", "⌘ / Ctrl Z"],
        ].map(([label, key]) => (
          <React.Fragment key={key}>
            <dt>{label}</dt>
            <dd>{key}</dd>
          </React.Fragment>
        ))}
      </dl>
    </>
  );
}
export function Inspector({ api }) {
  const { selected, item, meta, edits, patch, update, remove, select } = api;
  const kind = selected?.kind;
  const isCaption = kind === "captions" && !edits.captionsRemoved;
  const title = isCaption
    ? "Phụ đề"
    : !item
      ? "Dự án"
      : kind === "clips"
        ? "Cảnh quay"
        : kind === "tracks"
          ? roles[
              audioRole(
                meta.audio.find((a) => a.id === item.sourceId),
                item,
              )
            ]
          : {
              text: "Văn bản",
              image: "Ảnh",
              video: "Video",
              control:
                meta.controls.find((c) => c.key === item.key)?.group ||
                "Hiệu ứng",
            }[item.type];
  const index = edits.layers.indexOf(item);
  const changeOrder = (delta) => {
    const layers = edits.layers.slice();
    layers.splice(index + delta, 0, ...layers.splice(index, 1));
    patch({ layers });
  };
  return (
    <aside className="inspector" aria-label="Thuộc tính">
      <div className="panel-title">
        <h3 className={item?.type === "text" ? "type-text" : ""}>{title}</h3>
        <span className="spacer" />
        {(item || isCaption) && (
          <>
            {kind !== "tracks" && (
              <Tool
                icon={
                  (isCaption ? !edits.captions : item.hidden) ? "blind" : "eye"
                }
                label={
                  isCaption
                    ? !edits.captions
                      ? "Hiện phụ đề"
                      : "Ẩn phụ đề"
                    : item.hidden
                      ? "Hiện lớp"
                      : "Ẩn lớp"
                }
                onClick={() => api.toggle(selected)}
              />
            )}
            <Tool
              icon="trash"
              label="Xóa lớp đang chọn"
              onClick={() => remove(selected)}
            />
          </>
        )}
        <Tool
          icon="sliders"
          label="Thiết lập dự án"
          onClick={() => select(null, false)}
        />
        <Tool
          icon="close"
          className="phone-only"
          label="Đóng thuộc tính"
          onClick={() => api.setPanel(null)}
        />
      </div>
      <section className="panel-scroll" key={item?.id ?? kind ?? "project"}>
        {isCaption ? (
          <CaptionsPanel api={api} />
        ) : !item ? (
          <ProjectPanel api={api} />
        ) : kind === "clips" ? (
          <ClipPanel {...{ api, item }} />
        ) : kind === "tracks" ? (
          <AudioPanel {...{ api, item }} />
        ) : (
          <>
            {item.type === "text" && <TextPanel {...{ api, item }} />}
            {item.sourceId && (
              <strong className="title-long">
                {meta.media.find((a) => a.id === item.sourceId)?.name}
              </strong>
            )}
            <Timing {...{ api, item }} />
            {item.type === "control" ? (
              <Properties
                {...{ meta, edits, patch }}
                group={title}
                shot={meta.shots.find((s) => s.id === api.current?.sourceId)}
              />
            ) : (
              <>
                <Transform {...{ item, update }} />
                <div className="row">
                  <Tool
                    icon="up"
                    label="Đưa lên trên"
                    disabled={index === edits.layers.length - 1}
                    onClick={() => changeOrder(1)}
                  >
                    Đưa lên
                  </Tool>
                  <Tool
                    icon="down"
                    label="Đưa xuống dưới"
                    disabled={!index}
                    onClick={() => changeOrder(-1)}
                  >
                    Đưa xuống
                  </Tool>
                </div>
              </>
            )}
          </>
        )}
      </section>
    </aside>
  );
}
