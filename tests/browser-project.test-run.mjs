import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { unpack } from "../engine/derstu/project.mjs";

// Serve dist with no Vite plugins or Studio middleware, like the Vercel build.
const server = await preview({
  configFile: false,
  preview: { host: "127.0.0.1", port: 0 },
});
const url = server.resolvedUrls.local[0];
const work = fs.mkdtempSync(path.join(os.tmpdir(), "derstu-browser-"));
const input =
  process.env.DERSTU_TEST_ARCHIVE || "samples/DerstuTimeline.derstu";
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.DERSTU_CHROME || fs.existsSync(chrome)
      ? { executablePath: process.env.DERSTU_CHROME || chrome }
      : {}),
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const errors = [],
    posts = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().startsWith(url))
      posts.push(request.url());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const slider = page.getByRole("slider", { name: "Vị trí phát" });
  async function load(file) {
    await page.goto(url);
    await page.setInputFiles("#file", file);
    await page
      .locator(".player-box canvas")
      .first()
      .waitFor({ timeout: 45000 });
    await slider.waitFor();
  }
  const ff = (binary, args) => execFileSync(binary, args, { encoding: "utf8" });
  await load(input);
  const total = Number(await slider.getAttribute("aria-valuemax")) + 1;
  assert.ok(total >= 24);
  const tone = path.join(work, "test-tone.wav");
  ff("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:sample_rate=48000:duration=1",
    tone,
  ]);
  await page.setInputFiles('input[type="file"]', tone);
  await page
    .locator('[data-lane="music"] .waveform path[d^=M]')
    .last()
    .waitFor();
  await slider.focus();
  for (let i = 0; i < 11; i++) await slider.press("ArrowRight");
  assert.equal(await slider.getAttribute("aria-valuenow"), "11");
  await button("Đặt cuối").click();

  const download = async (action, name) => {
    const pending = page.waitForEvent("download", { timeout: 120000 });
    await button(action).click();
    if (action === "Xuất MP4") await button("Bắt đầu xuất").click();
    const output = path.join(work, name);
    await (await pending).saveAs(output);
    return output;
  };
  const saved = await download("Lưu .derstu", "saved.derstu");
  const reopened = await unpack(saved, path.join(work, "unpacked"));
  assert.equal(reopened.edits.to, 11);
  assert.ok(reopened.audio.some((source) => source.name === "test-tone.wav"));
  await load(saved);
  const movie = await download("Xuất MP4", "movie.mp4");
  const { streams } = JSON.parse(
    ff("ffprobe", ["-v", "error", "-show_streams", "-of", "json", movie]),
  );
  assert.equal(streams[0].codec_name, "h264");
  assert.equal(Number(streams[0].nb_frames), 12);
  assert.equal(streams[0].width, reopened.width);
  assert.equal(streams[0].height, reopened.height);
  assert.equal(streams[1].codec_name, "aac");
  const rgb = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    movie,
    "-frames:v",
    "1",
    "-vf",
    "scale=24:24",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  ]);
  assert.ok(
    new Set(rgb).size > 30,
    "The rendered frame must contain more than a blank canvas.",
  );
  assert.deepEqual(posts, []);
  assert.deepEqual(errors, []);
  console.log(
    "Static import, media, .derstu round-trip and 12-frame H.264/AAC export passed.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
  fs.rmSync(work, { recursive: true, force: true });
}
