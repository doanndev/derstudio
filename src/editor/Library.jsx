import React, { useState, useRef } from "react";
import { Icon, Tool } from "./Icon";
import { time, roles, pad } from "./history";
import { audioRole } from "../../engine/derstu/timeline.mjs";
import { staticFile } from "remotion";

export function Library({ api }) {
  const {
    meta,
    edits,
    current,
    selected,
    select,
    addMedia,
    addSource,
    addFiles,
  } = api;
  const [role, chooseRole] = useState("music");
  const input = useRef(null);
  const [hover, over] = useState(false);
  const audio = api.tab === "audio";
  const media = api.tab !== "clips";
  const pick = async (files) => {
    if (!files.length) return;
    api.setTab(audio ? "audio" : "media");
    await addFiles(files, role);
  };
  return (
    <aside
      aria-label="Thư viện"
      className={"library " + (hover ? "dragging" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        over(true);
      }}
      onDragLeave={() => over(false)}
      onDrop={(e) => {
        e.preventDefault();
        over(false);
        pick([...e.dataTransfer.files]);
      }}
    >
      <div className="panel-title">
        <button aria-pressed={!media} onClick={() => api.setTab("clips")}>
          Cảnh quay
        </button>
        <button
          aria-pressed={api.tab === "media"}
          onClick={() => api.setTab("media")}
        >
          Tư liệu
        </button>
        <button aria-pressed={audio} onClick={() => api.setTab("audio")}>
          Âm thanh
        </button>
        <span className="spacer" />
        <Tool
          className="phone-only"
          icon="close"
          label="Đóng thư viện"
          onClick={() => api.setPanel(null)}
        />
      </div>
      <section className="panel-scroll">
        <input
          hidden
          ref={input}
          type="file"
          accept={
            audio
              ? ".wav,.mp3,.m4a,.aac,.ogg,.flac"
              : ".jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.m4v,.wav,.mp3,.m4a,.aac,.ogg,.flac"
          }
          multiple
          aria-label="Tải tư liệu"
          onChange={(e) => {
            pick([...e.target.files]);
            e.target.value = "";
          }}
        />
        <button
          className="full upload"
          disabled={!!api.busy}
          onClick={() => input.current.click()}
        >
          <Icon name="add" />
          {audio ? "Nhập âm thanh" : "Nhập tư liệu"}
        </button>
        {!media ? (
          <>
            <div className="section-label">
              Cảnh trên timeline <output>{edits.clips.length}</output>
            </div>
            <div className="shot-list">
              {edits.clips.map((clip, i) => {
                const s = meta.shots.find((s) => s.id === clip.sourceId);
                return (
                  <button
                    key={clip.id}
                    title={s.name + " · " + time(clip.start, meta.fps)}
                    aria-pressed={
                      selected?.kind === "clips" && selected.id === clip.id
                    }
                    data-scene={clip.id}
                    className={
                      "shot " +
                      (selected?.kind === "clips" && selected.id === clip.id
                        ? "selected "
                        : "") +
                      (current === clip ? "playing" : "")
                    }
                    onClick={() => {
                      api.jump(clip.start);
                      select({ kind: "clips", id: clip.id }, false);
                    }}
                  >
                    <span className="thumb">
                      {api.thumbs[s.id] ? (
                        <img loading="lazy" src={api.thumbs[s.id]} alt="" />
                      ) : (
                        <span className="thumb-placeholder">
                          <Icon name="film" />
                          {pad(i + 1)}
                        </span>
                      )}
                      <b>{(clip.duration / meta.fps).toFixed(2)} s</b>
                    </span>
                    <span className="shot-content">{s.name}</span>
                    {clip.hidden && <Icon name="blind" size={14} />}
                  </button>
                );
              })}
            </div>
            <details className="group" open={!edits.clips.length || undefined}>
              <summary>Cảnh nguồn</summary>
              <p className="info">
                Chọn cảnh để chèn vào khoảng trống tại vạch phát. Nếu đã có
                hình, cảnh sẽ được nối vào cuối.
              </p>
              {meta.shots.map((s) => (
                <button
                  className="asset"
                  key={s.id}
                  onClick={() => addSource(s)}
                >
                  <Icon name="film" />
                  <span>{s.name}</span>
                  <Icon name="add" size={14} />
                </button>
              ))}
            </details>
          </>
        ) : (
          <>
            <p className="info">
              {audio
                ? "Chọn loại âm thanh rồi nhập tệp để chèn tại vạch phát."
                : "Kéo ảnh, video hoặc âm thanh vào đây để chèn tại vạch phát."}
            </p>
            <label className="field">
              Loại tệp âm thanh
              <select value={role} onChange={(e) => chooseRole(e.target.value)}>
                {["music", "voice", "sfx", "ambience"].map((v) => (
                  <option key={v} value={v}>
                    {roles[v]}
                  </option>
                ))}
              </select>
            </label>
            <div className="section-label">Nguồn đã nhập</div>
            {[
              ...(audio ? [] : meta.media.filter((a) => a.kind !== "audio")),
              ...meta.audio,
            ].map((a) => {
              const title = a.name ?? a.src.split("/").pop();
              return (
                <button
                  title={"Chèn " + title}
                  className="asset"
                  key={a.id}
                  onClick={() => addMedia([a])}
                >
                  {a.kind === "image" ? (
                    <img src={a.url ?? staticFile(a.src)} alt="" />
                  ) : (
                    <Icon
                      name={
                        a.kind === "video"
                          ? "film"
                          : audioRole(a) === "music"
                            ? "music"
                            : "wave"
                      }
                      size={20}
                    />
                  )}
                  <span>
                    {title}
                    <small>
                      {a.kind === "image"
                        ? "Ảnh"
                        : a.kind === "video"
                          ? "Video"
                          : roles[audioRole(a)]}
                    </small>
                  </span>
                  <Icon name="add" size={14} />
                </button>
              );
            })}
            {(audio || !meta.media.length) && !meta.audio.length && (
              <p className="info">Các tệp bạn nhập sẽ xuất hiện ở đây.</p>
            )}
            {!audio && !!meta.sourceLayers.length && (
              <>
                <div className="section-label">Lớp gốc</div>
                {meta.sourceLayers.map((layer) => (
                  <button
                    key={layer.id}
                    className="asset"
                    onClick={() => api.restoreLayer(layer)}
                  >
                    <Icon name="layers" />
                    <span>{layer.name ?? layer.text ?? layer.id}</span>
                    <Icon name="add" />
                  </button>
                ))}
              </>
            )}
            {!audio && !!meta.words.length && (
              <button className="full" onClick={api.openCaptions}>
                <Icon name="captions" />
                {edits.captionsRemoved ? "Khôi phục phụ đề" : "Sửa phụ đề"}
              </button>
            )}
          </>
        )}
      </section>
    </aside>
  );
}
