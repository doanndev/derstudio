import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { Icon } from "./Icon";
import { time } from "./history";

type Props = {
  meta: {
    id: string;
    fps: number;
    width: number;
    height: number;
    frames: number;
    settings: { crf: number };
  };
  edits: { from: number; to: number };
  close: () => void;
  browser?: boolean;
  submit: (options: {
    name: string;
    quality: "" | "compact" | "balanced" | "high";
    from: number;
    to: number;
  }) => void;
};

export function ExportDialog({ meta, edits, close, submit, browser }: Props) {
  const [name, setName] = useState(meta.id);
  const [quality, setQuality] = useState<"" | "compact" | "balanced" | "high">(
    "",
  );
  const clipped = edits.from !== 0 || edits.to !== meta.frames - 1;
  const [all, setAll] = useState(!clipped);
  const from = all ? 0 : edits.from,
    to = all ? meta.frames - 1 : edits.to;
  const safeName = name
    .trim()
    .replace(/\.mp4$/i, "")
    .trim();
  const valid = safeName && !/[\\/:*?"<>|]/.test(safeName);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[130] bg-black/65" />
        <Dialog.Content className="export-dialog fixed top-1/2 left-1/2 z-[131] grid w-[min(92vw,440px)] -translate-1/2 gap-4 overflow-y-auto rounded-xl border border-line bg-panel p-5 text-sm">
          <div className="flex items-center justify-between">
            <Dialog.Title className="m-0 text-xl font-semibold">
              Xuất video
            </Dialog.Title>
            <Dialog.Close aria-label="Đóng cửa sổ xuất">
              <Icon name="close" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="text-muted">
            MP4 · H.264 / AAC · {meta.width} × {meta.height} · {meta.fps} fps
          </Dialog.Description>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) submit({ name: safeName + ".mp4", quality, from, to });
            }}
          >
            <label>
              Tên tệp
              <input
                autoFocus
                maxLength={100}
                required
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!valid}
              />
            </label>
            {!valid && (
              <p role="alert">
                Nhập tên tệp hợp lệ, không chứa dấu gạch chéo hoặc ký tự đặc
                biệt.
              </p>
            )}
            <label>
              Chất lượng
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as typeof quality)}
              >
                <option value="">
                  Theo dự án{browser ? "" : " (CRF " + meta.settings.crf + ")"}
                </option>
                <option value="high">Cao{!browser && " (CRF 16)"}</option>
                <option value="balanced">
                  Cân bằng{!browser && " (CRF 21)"}
                </option>
                <option value="compact">
                  Tệp nhỏ{!browser && " (CRF 26)"}
                </option>
              </select>
            </label>
            <label>
              Phạm vi
              <select
                value={all ? "all" : "range"}
                onChange={(e) => setAll(e.target.value === "all")}
              >
                <option value="all">Toàn bộ timeline</option>
                <option disabled={!clipped} value="range">
                  Khoảng đã chọn
                </option>
              </select>
            </label>
            <p className="text-muted" aria-live="polite">
              {time(from, meta.fps)} – {time(to, meta.fps)} ·{" "}
              {((to - from + 1) / meta.fps).toFixed(2)} giây
            </p>
            <div className="mt-2 flex justify-end gap-2">
              <Dialog.Close type="button">Hủy</Dialog.Close>
              <button
                className="primary flex items-center gap-2"
                disabled={!valid}
              >
                <Icon name="export" />
                Bắt đầu xuất
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
