import Phaser from "phaser";

type Palette = Record<string, string>;

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) {
    throw new Error("2d canvas unavailable");
  }
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function fromRows(rows: ReadonlyArray<string>, palette: Palette): HTMLCanvasElement {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const [c, ctx] = canvasOf(w, h);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row.charAt(x);
      const color = palette[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  return c;
}

function disc(d: number, color = "#ffffff"): HTMLCanvasElement {
  const [c, ctx] = canvasOf(d, d);
  ctx.fillStyle = color;
  const r = d / 2;
  for (let y = 0; y < d; y++) {
    for (let x = 0; x < d; x++) {
      if (Math.hypot(x + 0.5 - r, y + 0.5 - r) <= r + 0.05) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return c;
}

function radial(size: number, stops: Array<[number, string]>, reach = 1): HTMLCanvasElement {
  const [c, ctx] = canvasOf(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, (size / 2) * reach);
  for (const [t, color] of stops) {
    g.addColorStop(t, color);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function add(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement, smooth = false): void {
  if (scene.textures.exists(key)) {
    return;
  }
  const tex = scene.textures.addCanvas(key, canvas);
  if (tex && smooth) {
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
}

export function createProceduralTextures(scene: Phaser.Scene): void {
  add(scene, "fx.px", disc(1));
  add(scene, "fx.dot2", disc(2));
  add(scene, "fx.dot3", disc(3));
  add(scene, "fx.dot4", disc(4));
  add(scene, "fx.dot6", disc(6));
  add(scene, "fx.dot8", disc(8));
  add(scene, "fx.dot12", disc(12));
  add(
    scene,
    "fx.glow",
    radial(64, [
      [0, "rgba(255,255,255,1)"],
      [0.35, "rgba(255,255,255,0.45)"],
      [1, "rgba(255,255,255,0)"],
    ]),
    true,
  );
  add(
    scene,
    "fx.vignette",
    radial(
      256,
      [
        [0, "rgba(0,6,8,0)"],
        [0.5, "rgba(0,6,8,0)"],
        [0.78, "rgba(0,6,8,0.12)"],
        [1, "rgba(0,4,6,0.32)"],
      ],
      Math.SQRT2,
    ),
    true,
  );
  add(
    scene,
    "fx.edge",
    radial(
      256,
      [
        [0, "rgba(255,255,255,0)"],
        [0.42, "rgba(255,255,255,0)"],
        [0.72, "rgba(255,255,255,0.38)"],
        [1, "rgba(255,255,255,1)"],
      ],
      Math.SQRT2,
    ),
    true,
  );
  add(scene, "fx.line", fromRows(["xxxxxxxxxxxxxxxx"], { x: "#ffffff" }));
  add(scene, "fx.spark", fromRows(["xxxx", ".xx."], { x: "#ffffff" }));
  add(
    scene,
    "fx.hex",
    fromRows(["..ooo..", ".oxxxo.", "oxwxxxo", "oxxxxxo", "oxxxxxo", ".oxxxo.", "..ooo.."], {
      o: "#5a1a6e",
      x: "#d784ff",
      w: "#fbe3ff",
    }),
  );
  add(
    scene,
    "fx.spore",
    fromRows([".ooo.", "oxwxo", "oxxxo", "oxxxo", ".ooo."], {
      o: "#4a1150",
      x: "#ff8fe6",
      w: "#ffffff",
    }),
  );
  add(
    scene,
    "fx.seed",
    fromRows([".oo.", "oxwo", "oxxo", "oxxo", ".oo."], {
      o: "#3d2a10",
      x: "#ffd36b",
      w: "#fff6c8",
    }),
  );
  add(scene, "fx.cilium", fromRows(["x", "x", "y"], { x: "#f7b6ff", y: "#ffffff" }));
  add(
    scene,
    "fx.fang",
    fromRows(["o...", "xo..", "wxo.", "xxxo", "wxo.", "xo..", "o..."], {
      o: "#401028",
      x: "#ffe0f4",
      w: "#ffffff",
    }),
  );
  add(
    scene,
    "fx.chevron",
    fromRows(["xx....", ".xx...", "..xx..", "...xx.", "..xx..", ".xx...", "xx...."], {
      x: "#ffffff",
    }),
  );
  add(scene, "fx.square", fromRows(["xx", "xx"], { x: "#ffffff" }));
  add(
    scene,
    "fx.standin.tier.sparkle",
    fromRows(["...x...", "...x...", "..xwx..", "xxwwwxx", "..xwx..", "...x...", "...x..."], {
      x: "#ffffff",
      w: "#ffffff",
    }),
  );
  add(
    scene,
    "fx.standin.tier.mote",
    fromRows([".xx.", "xwwx", "xwwx", ".xx."], { x: "#d8d8d8", w: "#ffffff" }),
  );
  add(
    scene,
    "fx.standin.tier.bubble",
    fromRows([".xxx.", "xw..x", "x...x", "x...x", ".xxx."], { x: "#ffffff", w: "#ffffff" }),
  );
  add(scene, "fx.standin.tier.ray", ray(8, 64), true);
  add(scene, "fx.standin.tier.sheen", streak(24, 6), true);
}

function ray(w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvasOf(w, h);
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 1, h);
  ctx.lineTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w / 2 + 1, h);
  ctx.closePath();
  ctx.fill();
  return c;
}

function streak(w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvasOf(w, h);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.7, "rgba(255,255,255,0.85)");
  g.addColorStop(1, "rgba(255,255,255,1)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 1, w, h - 2);
  ctx.fillRect(w - 4, 0, 4, h);
  return c;
}
