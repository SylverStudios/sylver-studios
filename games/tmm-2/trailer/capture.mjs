// Films the shots in shots.mjs from the built game. See README.md.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { CHROMIUM, DIST, FFMPEG, TAKES } from "./paths.mjs";
import { SHOTS } from "./shots.mjs";

const FPS = 60;
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".png": "image/png",
  ".xml": "text/xml",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
};
/** The game renders one pixel per art pixel at both of these, and each is a third of the frame. */
const SCREENS = {
  wide: { width: 1920, height: 1080 },
  tall: { width: 1080, height: 1920 },
};
/** Noon in Washington on the day the facts were last checked. */
const NOON = Date.parse("2026-12-23T12:00:00-05:00");

const only = process.argv.slice(2).filter((word) => word !== "--tall");
const screen = process.argv.includes("--tall") ? "tall" : "wide";
mkdirSync(TAKES, { recursive: true });

/** Where what the page sends goes: the film to the encoder, the sound to a file. */
const reels = { film: null, sound: null };

const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  if (request.method === "POST") {
    const reel = path === "/film" ? reels.film : reels.sound;
    const parts = await request.toArray();
    const text = Buffer.concat(parts).toString("latin1");
    const bytes = Buffer.from(text.slice(text.indexOf(",") + 1), "base64");
    if (!reel.write(bytes)) {
      await once(reel, "drain");
    }
    response.writeHead(204).end();
    return;
  }
  const file = join(DIST, path === "/" ? "index.html" : path);
  try {
    let body = await readFile(file);
    if (extname(file) === ".js") {
      body = body
        .toString()
        .replace(/(\w+)=new (\w+)\.(default\.)?Game\(/, (made, name) =>
          made.replace(`${name}=`, `${name}=window.game=`),
        );
    }
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await once(server.listen(0, "127.0.0.1"), "listening");
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({
  executablePath: CHROMIUM,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});

/** Each shot gets its own luck, and the same luck every time. */
const seedOf = (id) => [...id].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 1e6;

async function take(shotId, shot) {
  const id = screen === "tall" ? `${shotId}-tall` : shotId;
  const { save, seconds, lead = 0.5, voice = {}, script = [], at = NOON } = shot;
  const frames = Math.round(seconds * FPS);
  const context = await browser.newContext({
    viewport: SCREENS[screen],
    hasTouch: screen === "tall",
    timezoneId: "America/New_York",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.addInitScript(
    ([options, state]) => {
      window.rigOptions = options;
      if (state) {
        localStorage.setItem("tmm2.save", state);
      }
    },
    [
      {
        seed: shot.seed ?? seedOf(shotId),
        startsAt: at,
        seconds: Math.ceil(seconds + lead + 12),
        voice,
      },
      save && JSON.stringify({ version: 4, savedAt: at, state: save }),
    ],
  );
  await page.addInitScript(readFileSync(new URL("page.js", import.meta.url), "utf8"));
  await page.goto(`${url}classic.html`);
  await page.evaluate(() => window.rig.open());
  if (save && !shot.staged) {
    await page.evaluate(() => window.rig.key("Enter"));
  }
  if (shot.before) {
    await page.evaluate(`(${shot.before})(window.rig.scene, window.rig)`);
  }
  await page.evaluate((count) => window.rig.skip(count), Math.round(lead * FPS));

  const { width, height } = await page.evaluate(() => ({
    width: window.game.scale.width,
    height: window.game.scale.height,
  }));
  const encoder = spawn(
    FFMPEG,
    [
      "-v",
      "error",
      "-y",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      `${width}x${height}`,
      "-r",
      `${FPS}`,
      "-i",
      "-",
      "-vf",
      "vflip,format=bgr24",
      "-c:v",
      "libx264rgb",
      "-qp",
      "0",
      "-preset",
      "ultrafast",
      "-g",
      "30",
      join(TAKES, `${id}.mkv`),
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  reels.film = encoder.stdin;
  reels.sound = createWriteStream(join(TAKES, `${id}.f32`));
  const seen = await page.evaluate(
    ([count, steps]) => window.rig.film(count, steps),
    [frames, script.map(([when, act]) => ({ at: when, act: `${act}` }))],
  );
  encoder.stdin.end();
  await once(encoder, "close");
  const heard = await page.evaluate((count) => window.rig.listen(count), frames);
  reels.sound.end();
  await once(reels.sound, "close");
  writeFileSync(join(TAKES, `${id}.json`), JSON.stringify({ frames, ...seen, ...heard }));
  await context.close();
  if (errors.length > 0) {
    throw new Error(`${id}: ${errors.join("\n")}`);
  }
}

if (!existsSync(DIST)) {
  throw new Error(`No build at ${fileURLToPath(new URL("../dist", import.meta.url))}`);
}
for (const [id, shot] of Object.entries(SHOTS)) {
  if (only.length === 0 || only.includes(id)) {
    const began = Date.now();
    await take(id, shot);
    process.stdout.write(
      `${id}: ${shot.seconds} s filmed in ${Math.round((Date.now() - began) / 1000)} s\n`,
    );
  }
}
await browser.close();
server.close();
