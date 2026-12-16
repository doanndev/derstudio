import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { attachStudio } from "../engine/derstu/server.mjs";
test("local engine rejects cross-origin writes, survives broken imports and expires old sessions", async (t) => {
  const httpServer = createServer();
  attachStudio({
    httpServer,
    middlewares: {
      use: (handler) =>
        httpServer.on("request", (req, res) =>
          handler(req, res, () => {
            res.writeHead(404);
            res.end();
          }),
        ),
    },
  });
  httpServer.listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  t.after(() => httpServer.close());
  const origin = "http://127.0.0.1:" + httpServer.address().port;
  const post = (path, body, headers = {}) =>
    fetch(origin + path, {
      method: "POST",
      body,
      headers: { origin, "x-derstu": "1", ...headers },
    });
  assert.equal(
    (await post("/example", null, { origin: "http://example.test" })).status,
    400,
  );
  assert.equal((await post("/import", "no", { "x-derstu": "0" })).status, 400);
  const valid = await post(
    "/import",
    readFileSync(new URL("../samples/DerstuTimeline.derstu", import.meta.url)),
  );
  const prefix = await valid.text();
  assert.equal(valid.status, 200, prefix);
  assert.match(prefix, /^\/[a-f0-9-]{36}\/$/);
  assert.equal((await post("/import", "bad zip")).status, 400);
  const current = await fetch(origin + prefix + "session");
  assert.equal(current.status, 200);
  const { edits } = await current.json();
  assert.equal(
    (await post(prefix + "save", JSON.stringify({ ...edits, from: -1 })))
      .status,
    400,
  );
  const next = await post("/example");
  assert.equal(next.status, 200, await next.text());
  assert.equal((await fetch(origin + prefix + "session")).status, 404);
});
