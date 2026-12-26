// Cuts the takes together as edit.mjs says. See README.md.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CUTS } from "./edit.mjs";
import { FFMPEG, TAKES, WORK } from "./paths.mjs";
import { curtain, enlarge, Picture, write } from "./picture.mjs";
import { mix } from "./sound.mjs";

const FPS = 60;
const SCALE = 3;
const name = process.argv[2] ?? "trailer";
const { width: WIDTH, height: HEIGHT, megabytes, edit, takes: suffix = "" } = CUTS[name];
const EDIT = edit.map((clip) => (clip.take ? { ...clip, take: clip.take + suffix } : clip));
const LOUDNESS = -14;
const CEILING = -1.5;

const say = (line) => process.stdout.write(`${line}\n`);

/** Gives every clip a start on a whole frame, and every loop an end. */
function timeline() {
  let frame = 0;
  let playing = null;
  const music = [];
  const clips = EDIT.map((clip) => {
    const start = frame / FPS;
    if (clip.music !== undefined) {
      if (playing) {
        playing.seconds = start - playing.start;
      }
      playing = clip.music && { ...clip.music, start, fadeOut: 0.03 };
      if (playing) {
        music.push(playing);
      }
    }
    const seconds = clip.seconds ?? (clip.beats * 60) / playing.bpm;
    const frames = Math.round(seconds * FPS);
    frame += frames;
    return { ...clip, start, frames, seconds: frames / FPS };
  });
  const total = frame / FPS;
  if (playing) {
    playing.seconds = total - playing.start;
    playing.fadeOut = EDIT.at(-1).fadeOut ?? 0.03;
  }
  return { clips, music, total };
}

const ARROW = [
  "#",
  "##",
  "#o#",
  "#oo#",
  "#ooo#",
  "#oooo#",
  "#ooooo#",
  "#oooooo#",
  "#ooooooo#",
  "#oooooooo#",
  "#ooooo#####",
  "#oo#oo#",
  "#o# #oo#",
  "##  #oo#",
  "     #oo#",
  "     ###",
];
/** The mouse. Browsers draw it over the page, so a film of the page has none. Phones have none. */
function arrow(picture, [x, y, pressed]) {
  ARROW.forEach((row, down) =>
    row.split("").forEach((dot, across) => {
      if (dot !== " ") {
        const colour = dot === "#" ? 0 : pressed ? 0xff_d5_4a : 0xff_ff_ff;
        picture.fill(colour, x + across, y + down + (pressed ? 1 : 0), 1, 1);
      }
    }),
  );
}

async function* footage({ take, from, frames }) {
  const { width, height, pointer } = JSON.parse(readFileSync(join(TAKES, `${take}.json`), "utf8"));
  const first = Math.round(from * FPS);
  if (first + frames > pointer.length) {
    throw new Error(`${take} is too short for ${from} s and ${frames} frames`);
  }
  const decoder = spawn(
    FFMPEG,
    [
      "-v",
      "error",
      "-ss",
      `${Math.max(0, (first - 0.5) / FPS)}`,
      "-i",
      join(TAKES, `${take}.mkv`),
      "-frames:v",
      `${frames}`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const size = width * height * 4;
  let held = [];
  let bytes = 0;
  let shown = 0;
  for await (const chunk of decoder.stdout) {
    held.push(chunk);
    bytes += chunk.length;
    if (bytes < size) {
      continue;
    }
    const all = Buffer.concat(held);
    let read = 0;
    for (; bytes - read >= size; read += size) {
      const pixels = new Uint32Array(
        all.buffer.slice(all.byteOffset + read, all.byteOffset + read + size),
      );
      const picture = new Picture(width, height, pixels);
      if (pointer[first + shown] && WIDTH > HEIGHT) {
        arrow(picture, pointer[first + shown]);
      }
      shown += 1;
      yield picture;
    }
    held = [all.subarray(read)];
    bytes -= read;
  }
  if (shown !== frames) {
    throw new Error(`${take} gave ${shown} frames, not ${frames}`);
  }
}

/** A title card on the game's curtain. Each line lands big and settles. */
function* titles({ card, frames }) {
  const cloth = curtain(WIDTH, HEIGHT);
  for (let frame = 0; frame < frames; frame++) {
    const picture = new Picture(WIDTH, HEIGHT, cloth.pixels.slice());
    for (const { words, art, y, scale = 2, after = 0, tint, font } of card) {
      const age = frame - Math.round(after * FPS);
      if (age < 0) {
        continue;
      }
      const size = scale + (age < 3 ? 1 : 0);
      const drop = age < 3 ? 0 : ([3, -2, 1][Math.floor((age - 3) / 2)] ?? 0);
      if (art) {
        const logo = Picture.load(art);
        const [x, top] = [(WIDTH - logo.width * size) / 2, y - (logo.height * size) / 2 + drop];
        picture.draw(logo, Math.round(x), Math.round(top), { scale: size });
      } else {
        write(picture, words, WIDTH / 2 + size, y + drop + size, {
          font,
          scale: size,
          tint: 0x30_04_08,
        });
        write(picture, words, WIDTH / 2, y + drop, { font, scale: size, tint });
      }
    }
    yield picture;
  }
}

async function* pictures(clips) {
  for (const clip of clips) {
    const { zoom = 1, at = [WIDTH / 2, HEIGHT / 2] } = clip;
    const screen = new Picture(WIDTH, HEIGHT);
    for await (const picture of clip.card ? titles(clip) : footage(clip)) {
      enlarge(picture, screen, {
        scale: zoom,
        x: Math.round(at[0] - WIDTH / 2 / zoom),
        y: Math.round(at[1] - HEIGHT / 2 / zoom),
      });
      yield screen;
    }
  }
}

function measure(file) {
  const { stderr } = spawnSync(
    FFMPEG,
    ["-hide_banner", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"],
    { encoding: "utf8", maxBuffer: 2 ** 27 },
  );
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  return {
    loudness: Number(/I:\s+(-?[\d.]+)/.exec(summary)[1]),
    peak: Number(/Peak:\s+(-?[\d.]+)/.exec(summary)[1]),
  };
}

/** Brings the mix to the loudness the video sites play at, and catches what sticks out. */
function master(folder) {
  const from = join(folder, "mix.wav");
  const to = join(folder, "master.wav");
  const limit = 10 ** ((CEILING - 0.5) / 20);
  let gain = LOUDNESS - measure(from).loudness;
  for (let i = 0; i < 3; i++) {
    const filter = `volume=${gain}dB,aresample=192000,alimiter=limit=${limit}:level=0:attack=2:release=60,aresample=48000`;
    execFileSync(FFMPEG, ["-v", "error", "-y", "-i", from, "-af", filter, "-c:a", "pcm_f32le", to]);
    gain += LOUDNESS - measure(to).loudness;
  }
  return to;
}

const { clips, music, total } = timeline();
const folder = join(WORK, name);
mkdirSync(folder, { recursive: true });
for (const { take } of clips) {
  if (take && !existsSync(join(TAKES, `${take}.json`))) {
    throw new Error(`Film ${take} first`);
  }
}
clips.forEach(({ take, card, start, seconds }) =>
  say(
    `${start.toFixed(2).padStart(6)}  ${seconds.toFixed(2)}  ${take ?? card.map(({ words, art }) => words ?? art).join(" / ")}`,
  ),
);
say(`${total.toFixed(2).padStart(6)}  end`);
writeFileSync(join(folder, "timeline.json"), JSON.stringify({ clips, music, total }, null, 2));
mix({ clips, music, total }, folder);
const sound = master(folder);

/** The cut at the game's own size, without losing anything. */
const small = join(folder, "small.mkv");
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
    `${WIDTH}x${HEIGHT}`,
    "-r",
    `${FPS}`,
    "-i",
    "-",
    "-c:v",
    "libx264rgb",
    "-qp",
    "0",
    "-preset",
    "ultrafast",
    small,
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
for await (const picture of pictures(clips)) {
  const { buffer, byteOffset, byteLength } = picture.pixels;
  if (!encoder.stdin.write(Buffer.from(Buffer.from(buffer, byteOffset, byteLength)))) {
    await once(encoder.stdin, "drain");
  }
}
encoder.stdin.end();
const [code] = await once(encoder, "close");
if (code !== 0) {
  throw new Error(`ffmpeg stopped with ${code}`);
}

/** Two passes, to spend the bits a small file has where the money flies. */
const film = join(folder, `${name}.mp4`);
const silent = join(folder, "silent.mp4");
const kilobits = Math.floor((megabytes * 8000) / total) - 200;
const ffmpeg = (...args) =>
  execFileSync(FFMPEG, ["-v", "error", "-y", ...args], {
    cwd: folder,
    stdio: ["ignore", "inherit", "inherit"],
  });
for (const pass of [1, 2]) {
  ffmpeg(
    "-i",
    small,
    "-vf",
    `scale=${WIDTH * SCALE}:${HEIGHT * SCALE}:flags=neighbor:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    "-c:v",
    "libx264",
    "-preset",
    process.env.TRAILER_PRESET ?? "slow",
    "-tune",
    "animation",
    "-b:v",
    `${kilobits}k`,
    "-maxrate",
    "12M",
    "-bufsize",
    "16M",
    "-pass",
    `${pass}`,
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    ...(pass === 1 ? ["-f", "null", "-"] : [silent]),
  );
}
ffmpeg(
  "-i",
  silent,
  "-i",
  sound,
  "-map",
  "0:v",
  "-map",
  "1:a",
  "-c:v",
  "copy",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-movflags",
  "+faststart",
  film,
);
const { loudness, peak } = measure(film);
say(`${film}: ${loudness} LUFS, peak ${peak} dB`);

/** One frame from late in every clip, in order. */
const COLUMNS = 6;
const shown = clips.map(({ start, frames }) => `eq(n,${Math.round(start * FPS + frames * 0.75)})`);
const tiles = `${COLUMNS}x${Math.ceil(clips.length / COLUMNS)}`;
execFileSync(FFMPEG, [
  "-v",
  "error",
  "-y",
  "-i",
  film,
  "-fps_mode",
  "passthrough",
  "-frames:v",
  "1",
  "-vf",
  `select='${shown.join("+")}',scale=${WIDTH * 0.75}:-1:flags=area,tile=${tiles}:padding=6`,
  join(folder, "contact-sheet.png"),
]);
