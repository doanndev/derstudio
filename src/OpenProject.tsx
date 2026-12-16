import { useEffect, useRef, useState } from "react";
import { Icon } from "./editor/Icon";
import type { Workspace } from "./browser/workspace";
import sampleURL from "../samples/DerstuTimeline.derstu?url";
function ProjectArt() {
  return (
    <svg
      width="148"
      height="110"
      viewBox="0 0 148 110"
      fill="none"
      aria-hidden="true"
    >
      <g transform="rotate(-14 74 55)">
        <rect x="15" y="17" width="74" height="77" rx="10" fill="#a992ff" />
        <path d="M25 81L43 53L53 65L68 43L80 81Z" fill="#403267" />
        <circle cx="38" cy="36" r="7" fill="#403267" />
      </g>
      <g transform="rotate(10 90 55)">
        <rect
          x="54"
          y="15"
          width="80"
          height="83"
          rx="12"
          fill="#cefc78"
          stroke="#1b1c20"
          strokeWidth="4"
        />
        <path d="M84 40L109 56L84 72Z" fill="#21251c" />
      </g>
    </svg>
  );
}

function importError(message: string) {
  if (
    /BadZipFile|Invalid project path|derstu.json|\.derstu hợp lệ/i.test(message)
  )
    return "Gói .derstu bị hỏng hoặc thiếu dữ liệu. Hãy chọn lại tệp gốc.";
  if (/version|Unknown format|Unsupported/i.test(message))
    return "Studio chưa hỗ trợ phiên bản này. Hãy đóng gói lại dự án bằng phiên bản tương thích.";
  if (/Failed to fetch|NetworkError/i.test(message))
    return "Không tải được thư viện dựng cảnh. Hãy kiểm tra kết nối rồi thử lại.";
  if (/ENOENT|not found/i.test(message))
    return "Gói thiếu một tệp cần để mở dự án. Hãy kiểm tra lại tệp nguồn.";
  return (
    message.split("\n").filter(Boolean).at(-1)?.slice(0, 280) ||
    "Hãy kiểm tra tệp dự án và thử lại."
  );
}

export function OpenProject({
  onOpen,
}: {
  onOpen: (project: Workspace) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [over, highlight] = useState(false);
  const uploading = useRef(false);
  async function load(source: File | null) {
    if (uploading.current) return;
    if (source && !/\.derstu$/i.test(source.name))
      return setError("Hãy chọn một tệp có đuôi .derstu.");
    if (source && source.size > 540 * 1024 * 1024)
      return setError(
        "Gói quá lớn. Hãy giảm dung lượng tư liệu rồi đóng gói lại.",
      );
    uploading.current = true;
    setError("");
    setBusy(source ? "Đang kiểm tra dự án…" : "Đang mở dự án mẫu…");
    const timer = setTimeout(
      () => setBusy("Đang chuẩn bị hình và âm thanh…"),
      1000,
    );
    try {
      const { openWorkspace } = await import("./browser/workspace");
      const input =
        source ??
        (await fetch(sampleURL).then((response) => {
          if (!response.ok) throw Error("Không tải được dự án mẫu.");
          return response.blob();
        }));
      if (!input) throw Error("Hãy chọn một tệp .derstu.");
      onOpen(await openWorkspace(input));
    } catch (e) {
      setError(importError(String(e)));
      setBusy("");
      uploading.current = false;
    } finally {
      clearTimeout(timer);
    }
  }
  useEffect(() => {
    const motion = document.createElement("script");
    motion.type = "module";
    motion.src = "/assets/motion/motion.js";
    document.head.appendChild(motion);
    const drag = (e: DragEvent) => {
      e.preventDefault();
      highlight(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) highlight(false);
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      highlight(false);
      const files = e.dataTransfer?.files;
      if (files?.length === 1) load(files[0]);
      else setError("Mỗi lần chỉ mở một dự án .derstu.");
    };
    window.addEventListener("dragover", drag);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", drag);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return (
    <>
      <header className="start-header">
        <a className="skip skip-link" href="#pick">
          Chuyển đến nút mở dự án
        </a>
        <div className="wrap">
          <b className="logo">
            <img src="/derstu.svg" width="21" height="21" alt="" />
            Derstu
          </b>
          <small>STUDIO</small>
          <span className="spacer" />
          <small className="local">Xử lý trong trình duyệt</small>
        </div>
      </header>
      <main className="home">
        <section className="hero" data-enter>
          <div className="wrap">
            <div
              id="drop"
              className={over ? "hero-text over" : "hero-text"}
              aria-busy={!!busy}
            >
              <ProjectArt />
              <h1>Mở dự án video</h1>
              <p>
                Thả tệp <strong>.derstu</strong> để chỉnh sửa và xuất MP4
              </p>
              <div className="open-actions">
                <button
                  className="primary btn"
                  id="pick"
                  disabled={!!busy}
                  aria-describedby="message"
                  onClick={() => file.current?.click()}
                >
                  <Icon name="folder" size={18} />
                  Mở tệp .derstu
                </button>
                <button
                  className="btn"
                  disabled={!!busy}
                  onClick={() => load(null)}
                >
                  Mở dự án mẫu
                </button>
              </div>
              <input
                type="file"
                hidden
                id="file"
                ref={file}
                accept=".derstu"
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (f) load(f);
                }}
              />
              {busy && (
                <p
                  role="status"
                  className="mb-4 flex items-center justify-center gap-2"
                >
                  <span className="spinner" />
                  {busy}
                </p>
              )}
              {error && (
                <p role="alert" className="mb-4 break-words">
                  {error}
                </p>
              )}
              <p id="message">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M12 2 3 6v6q0 5 9 10 9-5 9-10V6zM8 12l3 3 5-6" />
                </svg>
                Chỉ mở dự án tin cậy. Mã trong tệp sẽ chạy trên máy bạn.
              </p>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
