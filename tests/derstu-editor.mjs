// Browser integration test. Set STUDIO_PLAYWRIGHT to an installed playwright-core
// folder (or install it locally). Uses Chrome and an isolated, random loopback port.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { preview } from "vite";
import fs from "node:fs";
import path from "node:path";

import { createRequire } from "node:module";
import { create } from "../engine/derstu/format.mjs";
import { pack, unpack, remove, temp } from "../engine/derstu/project.mjs";

const { chromium } = createRequire(import.meta.url)(
  process.env.STUDIO_PLAYWRIGHT || "playwright-core",
);
const dir = temp();
const ff = (...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
const root = create("CutTest", {
  root: dir,
  width: 640,
  height: 360,
  fps: 24,
  seconds: 4,
});
function fixture() {
  const put = (p, v) => fs.writeFileSync(root + "/" + p, JSON.stringify(v));
  const read = (p) => JSON.parse(fs.readFileSync(root + "/" + p));
  const t = read("timeline.json");
  fs.cpSync(root + "/src/scenes/scene-001", root + "/src/scenes/two", {
    recursive: true,
  });
  put("src/scenes/two/scene.json", { id: "two", name: "Cảnh mới" });
  t.scenes.push({ id: "two", start: 48 });
  for (const [role, hz] of [
    ["music", 440],
    ["sfx", 880],
  ]) {
    const src = "audio/" + role + "/tone.wav";
    ff(
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=" + hz + ":sample_rate=48000:duration=4",
      root + "/" + src,
    );
    t.audio.push({ id: role, src });
  }
  fs.writeFileSync(
    root + "/src/scenes/two/scene.css",
    ".derstu-test-scene{color:red}",
  );
  fs.appendFileSync(
    root + "/src/scenes/two/index.tsx",
    '\nimport "./scene.css";\n',
  );
  put("timeline.json", t);
  put("captions/captions.json", {
    words: [
      { w: "Xin chào", s: 0, e: 1 },
      { w: "Cảnh mới", s: 2, e: 3 },
    ],
    style: { font: "Arial", size: 23, lead: 0, stroke: 1 },
  });
  ff(
    "-f",
    "lavfi",
    "-i",
    "color=c=red:s=64x64",
    "-frames:v",
    "1",
    dir + "/mark.png",
  );
  ff(
    "-f",
    "lavfi",
    "-i",
    "color=c=green:s=160x90:r=24:d=1",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=200:duration=1",
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    dir + "/clip.mp4",
  );
}
let b, p, server;
const errors = [];
const button = (name) => p.getByRole("button", { name, exact: true });
const lane = (k) => p.locator('[data-lane="' + k + '"]');
const saveScreenshot = async (name) => {
  if (process.env.STUDIO_SHOTS)
    await p.screenshot({
      path: path.join(process.env.STUDIO_SHOTS, name + ".png"),
    });
};
async function load(url, source) {
  const response = await p.request.post(new URL("/import", url).href, {
    headers: { Origin: new URL(url).origin, "X-Derstu": "1" },
    data: fs.readFileSync(source),
  });
  const route = await response.text();
  assert.equal(response.ok(), true, route);
  await p.goto(new URL(route, url).href);
  await p.locator(".player-box canvas").first().waitFor({ timeout: 45000 });
  await p.locator(".timeline").waitFor();
  await p.waitForFunction(() => document.querySelector("canvas").width > 0);
}
async function drag(el, dx, dy = 0, xRatio = 0.5) {
  await el.scrollIntoViewIfNeeded();
  const rect = await el.boundingBox();
  assert(rect);
  const x = rect.x + rect.width * xRatio,
    y = rect.y + rect.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + dx, y + dy, { steps: 8 });
  await p.mouse.up();
}
async function at(f, n = 96) {
  const r = p.getByRole("slider", { name: "Vị trí phát" });
  const rect = await r.boundingBox();
  await p.mouse.click(rect.x + ((f + 0.3) * rect.width) / n, rect.y + 10);
  await p.waitForFunction(
    (x) =>
      document
        .querySelector('[aria-label="Vị trí phát"]')
        .getAttribute("aria-valuenow") === String(x),
    f,
  );
}
async function download(label, file) {
  const result = p.waitForEvent("download", { timeout: 120000 });
  await button(label).click();
  if (label === "Xuất MP4") await button("Bắt đầu xuất").click();
  const d = await result;
  await d.saveAs(file);
  assert(fs.statSync(file).size > 1000);
}
async function upload(file, selector) {
  const uploaded = p.waitForResponse((r) => r.url().includes("/media?"));
  await p.setInputFiles("input[type=file]", file);
  const response = await uploaded;
  if (!response.ok()) throw Error(await response.text());
  await selector.waitFor();
}
async function browserChecks(url) {
  await load(url, dir + "/test.derstu");
  assert.equal(await p.locator('link[href$="preview.css"]').count(), 1);
  assert.equal(await lane("control").count(), 2);
  assert.equal(await lane("music").count(), 1);
  await p.locator(".waveform path[d^=M]").first().waitFor();
  await saveScreenshot("before");
  await button("Xóa và dồn tất cả các lớp").click();
  assert.equal(await lane("clips").locator(".clip").count(), 1);
  assert.equal(await lane("captions").locator(".subtitles span").count(), 1);
  assert.equal(
    await p
      .getByRole("slider", { name: "Vị trí phát" })
      .getAttribute("aria-valuemax"),
    "47",
  );
  await button("Hoàn tác").click();
  assert.equal(
    await p
      .getByRole("slider", { name: "Vị trí phát" })
      .getAttribute("aria-valuemax"),
    "95",
  );
  await button("Nhân đôi lớp").click();
  assert.equal(await lane("clips").locator(".clip").count(), 3);
  await p.waitForFunction(
    () =>
      document
        .querySelector('[aria-label="Vị trí phát"]')
        .getAttribute("aria-valuenow") === "96",
  );
  assert.equal(
    await p
      .getByRole("slider", { name: "Vị trí phát" })
      .getAttribute("aria-valuemax"),
    "143",
  );
  await button("Hoàn tác").click();
  await at(0);
  console.log("OK · ripple delete, extend main track and undo");

  await button("Thêm chữ").click();
  await p.getByLabel("Nội dung chữ").fill("BẢN DỰNG");
  const overlay = p.locator("[data-overlay]");
  const box = await p.locator(".player-box").boundingBox();
  await drag(overlay, box.width * 0.05, box.height * -0.15);
  assert(
    Math.abs(parseFloat(await overlay.evaluate((el) => el.style.top)) - 22) < 1,
  );
  const grip = overlay.locator('[data-corner="2"]');
  await drag(grip, -box.width * 0.15);
  assert(parseFloat(await overlay.evaluate((el) => el.style.width)) < 70);
  await button("Hoàn tác").click();
  await drag(overlay.locator(".turn"), 33);
  assert(
    !(await overlay.evaluate((el) => el.style.transform)).includes(
      "rotate(0deg)",
    ),
  );
  await button("Hoàn tác").click();
  assert.equal(
    await p
      .getByRole("spinbutton", { name: "Góc xoay", exact: true })
      .inputValue(),
    "0",
  );
  assert.equal(
    await p
      .getByRole("spinbutton", { name: "Cỡ chữ", exact: true })
      .inputValue(),
    "33",
  );
  const text = lane("text").locator(".clip");
  const width = (await p.locator(".ruler .lane-body").boundingBox()).width;
  await drag(text.locator(".handle.right"), -width / 4);
  await drag(text, width / 8);
  assert(Math.abs((await text.boundingBox()).width - width / 2) < 3);
  assert(
    Math.abs(
      (await text.boundingBox()).x -
        (await p.locator(".ruler .lane-body").boundingBox()).x -
        width / 8,
    ) < 3,
  );
  console.log("OK · canvas and timeline drag");
  await button("Tách clip tại vạch phát").click();
  assert.equal(await lane("text").count(), 2);
  await button("Hoàn tác").click();
  assert.equal(await lane("text").count(), 1);
  await button("Nhân đôi lớp").click();
  assert.equal(await lane("text").count(), 2);
  await p.keyboard.press("Delete");
  assert.equal(await lane("text").count(), 1);
  await p.keyboard.press("Control+z");
  assert.equal(await lane("text").count(), 2);
  await p.keyboard.press("Control+Shift+z");
  assert.equal(await lane("text").count(), 1);
  await lane("text").locator('[aria-label^="Ẩn "]').click();
  assert.equal(await overlay.count(), 0);
  await lane("text").locator('[aria-label^="Hiện "]').click();
  await overlay.waitFor();
  await button("Tắt nhạc").click();
  await button("Bật nhạc").waitFor();
  await button("Xóa Hào quang").click();
  assert.equal(await lane("control").count(), 1);
  await lane("sfx").locator('[aria-label^="Tắt tiếng"]').click();
  await p.waitForFunction(
    () => !document.querySelector('audio[src*="/audio/sfx/"]'),
  );
  await lane("sfx").locator('[aria-label^="Bật tiếng"]').click();
  await p.waitForFunction(
    () => !!document.querySelector('audio[src*="/audio/sfx/"]'),
  );
  assert.equal(await p.locator('audio[src*="/audio/music/"]').count(), 0);
  console.log("OK · split, hide, duplicate, remove, history and mute");
  await at(16);
  await upload(dir + "/mark.png", lane("image"));
  await button("Xóa mark.png").click();
  await upload(dir + "/clip.mp4", lane("video").first());
  await p.locator("[data-overlay] video").waitFor();
  await button("Xóa clip.mp4").click();
  await button("Xóa Tiếng video").click();
  await upload(root + "/audio/sfx/tone.wav", lane("music").nth(1));
  await p
    .locator('.inspector select[aria-label="Loại âm thanh"]')
    .selectOption("ambience");
  await lane("ambience").locator('[aria-label^="Xóa"]').click();
  console.log("OK · add image, video, sound and remove their layers");
  await lane("clips").locator(".clip").first().click();
  await button("Chuyển cảnh ra sau").click();
  await p.getByRole("button", { name: "Cảnh quay", exact: true }).click();
  assert.equal(
    (await p.locator(".shot .shot-content").first().innerText()).startsWith(
      "Cảnh mới",
    ),
    true,
  );
  // Reuse both visual assets after deleting their original clips. Keep the
  // beginning of the export clear so it exercises ordinary Three.js as well.
  await button("Tư liệu").click();
  await at(30);
  await p
    .locator(".asset")
    .filter({ hasText: "clip.mp4" })
    .filter({ hasText: "Video" })
    .first()
    .click();
  await p.locator("[data-overlay] video").waitFor();
  await at(35);
  await p.locator(".asset").filter({ hasText: "mark.png" }).click();
  await p.locator("[data-overlay] img").waitFor();
  await at(18);
  await button("Đặt đầu").click();
  await at(41);
  await button("Đặt cuối").click();
  await lane("text").locator(".track-name").click();
  await saveScreenshot("edited");
  await download("Lưu .derstu", dir + "/edit.derstu");
  const opened = await unpack(dir + "/edit.derstu", dir + "/restored");
  assert.equal(opened.version, "1.1.0");
  const { edits } = opened;
  assert.equal(edits.from, 18);
  assert.equal(edits.to, 41);
  assert.equal(edits.layers.length, 4);
  assert.equal(edits.layers[1].text, "BẢN DỰNG");
  assert.equal(edits.layers[1].start, 12);
  assert.equal(edits.layers[1].duration, 48);
  assert.equal(edits.clips[0].sourceId, "two");
  assert.equal(edits.musicMuted, true);
  assert.equal(edits.tracks.length, 2);
  assert.equal(opened.media.length, 4);
  await load(url, dir + "/edit.derstu");
  await button("Bật nhạc").waitFor();
  assert.equal(await overlay.innerText(), "BẢN DỰNG");
  assert.equal(await lane("control").count(), 1);
  await download("Xuất MP4", dir + "/test.mp4");
  const info = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_name,width,height,nb_frames,duration",
      "-of",
      "json",
      dir + "/test.mp4",
    ]),
  );
  assert.equal(info.streams[0].nb_frames, "24");
  assert.equal(info.streams[0].codec_name, "h264");
  assert.equal(info.streams[1].codec_name, "aac");
  const sample = (n, x, y) => [
    ...ff(
      "-i",
      dir + "/test.mp4",
      "-vf",
      "select=eq(n\\," + n + "),crop=4:4:" + x + ":" + y + ",scale=1:1",
      "-frames:v",
      "1",
      "-pix_fmt",
      "rgb24",
      "-f",
      "rawvideo",
      "pipe:1",
    ),
  ];
  const video = sample(14, 320, 180),
    image = sample(20, 320, 180),
    background = sample(20, 35, 35);
  assert(
    video[1] > 100 && video[0] < 10,
    "Video was missing at frame 14: " + video,
  );
  assert(
    image[0] > 220 && image[1] < 10,
    "Image was missing above video: " + image,
  );
  assert(
    background[1] > 100 && background[0] < 10,
    "Video missing outside image: " + background,
  );
  console.log("OK · video and image layers preserved in export", {
    video,
    image,
    background,
  });
  assert(Math.abs(+info.streams[1].duration - 1) < 0.005);
  const samples = ff(
    "-i",
    dir + "/test.mp4",
    "-map",
    "0:a",
    "-ar",
    "48000",
    "-ac",
    "1",
    "-f",
    "s16le",
    "pipe:1",
  );
  function magnitude(f) {
    let cos = 0,
      sin = 0;
    for (let i = 4800; i < 43200; i++) {
      const x = samples.readInt16LE(i * 2);
      cos += x * Math.cos((2 * Math.PI * f * i) / 48000);
      sin += x * Math.sin((2 * Math.PI * f * i) / 48000);
    }
    return Math.hypot(cos, sin) / 38400;
  }
  const music = magnitude(440),
    sfx = magnitude(880);
  assert(
    sfx > 500 && music < sfx * 0.01,
    "Expected only SFX in exported media",
  );
  console.log("OK · saved, reopened, rendered 24 frames. FFT amplitudes", {
    music,
    sfx,
  });
  if (process.env.STUDIO_SHOTS)
    fs.copyFileSync(
      dir + "/test.mp4",
      path.join(process.env.STUDIO_SHOTS, "edited.mp4"),
    );
  await p.setViewportSize({ width: 390, height: 844 });
  await saveScreenshot("mobile");
  await button("Chèn văn bản").click();
  await p.getByLabel("Nội dung chữ").fill("Xin chào");
  await saveScreenshot("mobile-edit");
  const panel = await p.locator(".inspector").boundingBox();
  const view = await p.locator(".player-box").boundingBox();
  assert(view.y + view.height <= panel.y + 1);
  await button("Đóng thuộc tính").click();
  await p.locator(".timeline").waitFor();
  await button("Hoàn tác").click();
  await button("Hoàn tác").click();
  assert.equal(await lane("text").count(), 1);
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390);
  await p.setViewportSize({ width: 1440, height: 900 });
  await load(url, dir + "/test.derstu");
  await p.keyboard.press("Shift+Delete");
  await button("Hoàn tác").waitFor();
  await lane("captions").locator(".track-name").click();
  const cueStart = p.getByLabel("Bắt đầu phụ đề", { exact: true });
  const cueEnd = p.getByLabel("Kết thúc phụ đề", { exact: true });
  await cueStart.fill("0.25");
  await cueStart.press("Enter");
  await cueEnd.fill("0.875");
  await cueEnd.press("Enter");
  await download("Lưu .derstu", dir + "/ripple.derstu");
  await load(url, dir + "/ripple.derstu");
  assert.equal(
    await lane("captions").locator(".subtitles span").innerText(),
    "Cảnh mới",
  );
  assert.equal(
    await p
      .getByRole("slider", { name: "Vị trí phát" })
      .getAttribute("aria-valuemax"),
    "47",
  );
  await lane("captions").locator(".track-name").click();
  assert.equal(await cueStart.inputValue(), "0.25");
  assert.equal(await cueEnd.inputValue(), "0.875");
  await download("Xuất MP4", dir + "/short.mp4");
  const short = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=nb_frames,duration",
      "-of",
      "json",
      dir + "/short.mp4",
    ]),
  );
  console.log("Ripple streams", short.streams);
  assert.equal(+short.streams[0].nb_frames, 48);
  assert.equal(+short.streams[1].duration, 2);
  await p.goto(url);
  await button("Mở dự án mẫu").click();
  await p.waitForSelector(".player-box canvas", { timeout: 30000 });
  await p.waitForFunction(
    () => document.querySelectorAll(".shot img").length === 2,
  );
  assert.equal(await lane("control").count(), 3);
  assert.equal(await lane("text").count(), 2);
  console.log(
    "OK · shortened timeline, restored captions, second export, sample project",
  );
  assert.deepEqual(errors, []);
}
try {
  fixture();
  await pack(root, dir + "/test.derstu");
  server = await preview({ preview: { port: 0, host: "127.0.0.1" } });
  const url = "http://127.0.0.1:" + server.httpServer.address().port;
  b = await chromium.launch({
    ...(process.env.DERSTU_CHROME
      ? { executablePath: process.env.DERSTU_CHROME }
      : { channel: "chrome" }),
    args: ["--enable-unsafe-swiftshader"],
  });
  p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  p.on("console", (msg) => {
    if (msg.type() === "error")
      console.log("console", msg.text().slice(0, 240));
  });
  await browserChecks(url);
} catch (e) {
  if (p) {
    await saveScreenshot("failure");
    console.log((await p.locator("body").innerText()).slice(0, 750));
  }
  throw e;
} finally {
  if (b) await b.close();
  if (server) server.httpServer.close();
  remove(dir);
}
