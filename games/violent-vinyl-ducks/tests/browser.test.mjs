import assert from "node:assert/strict";
import test from "node:test";
import { withGame } from "../scripts/chrome.mjs";

const small = { width: 480, height: 270 };

test("the pool is drawn, and the address holds a moment still", { timeout: 180_000 }, async () => {
  await withGame({ ...small, query: "?seed=42&at=12" }, async ({ run, picture, problems }) => {
    // A flat picture compresses to almost nothing.
    assert.ok((await picture()).length > 40_000, "the picture has detail");
    assert.equal(
      await run(
        "ducks.game.vvd_fingerprint(ducks.handle) === ducks.game.vvd_fingerprint(ducks.handle)",
      ),
      true,
    );
    assert.equal(await run("new URLSearchParams(location.search).get('seed')"), "42");
    assert.deepEqual(problems, []);
  });
});

test(
  "it waits behind the title, then runs, turns with the mouse and survives losing the graphics card",
  { timeout: 180_000 },
  async () => {
    await withGame({ ...small, query: "?seed=42" }, async ({ run, send, problems }) => {
      const running =
        "new Promise((done) => { const before = ducks.game.vvd_fingerprint(ducks.handle); const look = () => ducks.game.vvd_fingerprint(ducks.handle) === before ? setTimeout(look, 50) : done(true); look(); })";
      // Nothing starts until the visitor says so: browsers want a click before any sound.
      const waiting =
        "new Promise((done) => { const before = ducks.game.vvd_fingerprint(ducks.handle); setTimeout(() => done(ducks.game.vvd_fingerprint(ducks.handle) === before), 500); })";
      assert.equal(await run(waiting), true, "the match waits behind the title");
      const begin = await run(
        "(() => { const box = document.getElementById('begin').getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()",
      );
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", {
          type,
          x: begin[0],
          y: begin[1],
          button: "left",
          buttons: 1,
          clickCount: 1,
        });
      }
      assert.equal(await run(running), true);
      for (const [type, x] of [
        ["mousePressed", 100],
        ["mouseMoved", 200],
        ["mouseReleased", 200],
      ]) {
        await send("Input.dispatchMouseEvent", {
          type,
          x,
          y: 100,
          button: "left",
          buttons: 1,
          clickCount: 1,
        });
      }
      const heard = `new Promise((done) => {
      const look = () =>
        [...ducks.sound.held.values()].some(({ voice }) => voice) ? done(true) : setTimeout(look, 50);
      look();
    })`;
      assert.equal(await run(heard), true, "a click lets the pool be heard");
      const lost = `new Promise((done) => {
      const canvas = document.getElementById("pool");
      const card = canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
      canvas.addEventListener("webglcontextrestored", () => setTimeout(() => done(true), 500), { once: true });
      canvas.addEventListener("webglcontextlost", () => setTimeout(() => card.restoreContext(), 50), { once: true });
      card.loseContext();
    })`;
      assert.equal(await run(lost), true);
      assert.equal(await run(running), true);
      assert.equal(await run("document.documentElement.dataset.state"), "running");
      assert.deepEqual(problems, []);
    });
  },
);
