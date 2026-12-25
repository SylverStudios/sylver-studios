import { PLACEHOLDER_KEYS, drawPlaceholder } from "./index.ts";
import type { PlaceholderArt } from "./index.ts";

const params = new URLSearchParams(location.search);
const scales = (params.get("scale") ?? "1,4,8")
  .split(",")
  .map(Number)
  .filter((s) => s > 0);
const only = params.get("only")?.split(",") ?? [];
const background = params.get("bg") ?? "#061A1C";
const showBody = params.has("body");

document.body.style.background = background;

const keys = PLACEHOLDER_KEYS.filter((k) => only.length === 0 || only.some((p) => k.startsWith(p)));

const t0 = performance.now();
const arts = new Map<string, PlaceholderArt>();
const timings = new Map<string, number>();
for (const key of PLACEHOLDER_KEYS) {
  const k0 = performance.now();
  const art = drawPlaceholder(key);
  timings.set(key, performance.now() - k0);
  if (art) {
    arts.set(key, art);
  }
}
const elapsed = performance.now() - t0;

const header = document.querySelector<HTMLElement>("#stats")!;
header.textContent = `${PLACEHOLDER_KEYS.length} keys drawn in ${elapsed.toFixed(1)} ms · showing ${keys.length} at ${scales.join("x, ")}x`;

function scaled(art: PlaceholderArt, frame: number, s: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = art.frameWidth * s;
  c.height = art.frameHeight * s;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    art.canvas,
    frame * art.frameWidth,
    0,
    art.frameWidth,
    art.frameHeight,
    0,
    0,
    c.width,
    c.height,
  );
  if (showBody && art.bodyRadius > 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c.width / 2, c.height / 2, art.bodyRadius * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  return c;
}

function animate(art: PlaceholderArt, s: number): HTMLCanvasElement {
  const frames = Array.from({ length: art.frames }, (_, f) => scaled(art, f, s));
  const c = scaled(art, 0, s);
  const ctx = c.getContext("2d")!;
  const period = 1000 / Math.max(art.fps, 1);
  const tick = (now: number): void => {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(frames[Math.floor(now / period) % art.frames], 0, 0);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  c.className = "anim";
  return c;
}

function tiled(art: PlaceholderArt, s: number, cols: number, rows: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = art.frameWidth * s * cols;
  c.height = art.frameHeight * s * rows;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.drawImage(
        art.canvas,
        0,
        0,
        art.frameWidth,
        art.frameHeight,
        x * art.frameWidth * s,
        y * art.frameHeight * s,
        art.frameWidth * s,
        art.frameHeight * s,
      );
    }
  }
  return c;
}

function nineSlice(art: PlaceholderArt, w: number, h: number, s: number): HTMLCanvasElement {
  const corner = 8;
  const src = art.canvas;
  const sw = art.frameWidth;
  const sh = art.frameHeight;
  const c = document.createElement("canvas");
  c.width = w * s;
  c.height = h * s;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const xs = [0, corner, sw - corner, sw];
  const ys = [0, corner, sh - corner, sh];
  const dx = [0, corner, w - corner, w];
  const dy = [0, corner, h - corner, h];
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      ctx.drawImage(
        src,
        xs[i],
        ys[j],
        xs[i + 1] - xs[i],
        ys[j + 1] - ys[j],
        dx[i] * s,
        dy[j] * s,
        (dx[i + 1] - dx[i]) * s,
        (dy[j + 1] - dy[j]) * s,
      );
    }
  }
  return c;
}

const root = document.querySelector<HTMLElement>("#sheet")!;
for (const key of keys) {
  const art = arts.get(key)!;
  const card = document.createElement("section");
  card.className = "card";
  const label = document.createElement("h2");
  label.textContent = key;
  const meta = document.createElement("p");
  meta.textContent = `${art.frameWidth}x${art.frameHeight} · ${art.frames}f @ ${art.fps}fps${art.loop ? " loop" : ""} · r=${art.bodyRadius} · ${timings.get(key)!.toFixed(1)} ms`;
  card.append(label, meta);
  for (const s of scales) {
    const row = document.createElement("div");
    row.className = "row";
    const tag = document.createElement("span");
    tag.className = "scale";
    tag.textContent = `${s}x`;
    row.append(tag);
    for (let f = 0; f < art.frames; f++) {
      row.append(scaled(art, f, s));
    }
    if (art.frames > 1) {
      row.append(animate(art, s));
    }
    card.append(row);
  }
  if (key.startsWith("bg.") && art.frames === 1) {
    const row = document.createElement("div");
    row.className = "row";
    row.append(tiled(art, 1, 3, 2));
    card.append(row);
  }
  if (key === "ui.panel" || key === "ui.button") {
    const row = document.createElement("div");
    row.className = "row";
    row.append(nineSlice(art, 72, 32, 4));
    card.append(row);
  }
  root.append(card);
}
