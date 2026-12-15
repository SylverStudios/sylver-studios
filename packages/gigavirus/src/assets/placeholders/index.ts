export interface PlaceholderArt {
  canvas: HTMLCanvasElement;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  loop: boolean;
  bodyRadius: number;
}

const SIZES = new Map<string, [number, number, string]>(
  Object.entries({
    "player.classic.t1": [32, 24, "#e03cff"],
    "player.classic.t2": [48, 40, "#e03cff"],
    "player.classic.t3": [96, 64, "#e03cff"],
    "player.classic.t4": [128, 104, "#e03cff"],
    "mob.dish.mote": [16, 10, "#f4f7a1"],
    "mob.dish.coccus": [24, 16, "#a6f04b"],
    "mob.dish.bacillus": [32, 24, "#d8ec4a"],
    "mob.dish.vibrio": [48, 36, "#48d8c8"],
    "mob.dish.paramecium": [64, 52, "#d9f59a"],
    "mob.dish.amoeba": [96, 76, "#8fe35a"],
    "mob.dish.rotifer": [128, 110, "#f2c14e"],
    "boss.colony": [256, 240, "#9ccf3e"],
    "boss.colony.nodule": [32, 24, "#f3f56a"],
    "ui.capsid.full": [12, 0, "#ff9ef2"],
    "ui.capsid.empty": [12, 0, "#3a2440"],
    "ui.lunge": [24, 0, "#ffffff"],
  }),
);

export const PLACEHOLDER_KEYS: ReadonlyArray<string> = [...SIZES.keys()];

export function drawPlaceholder(key: string): PlaceholderArt | null {
  const spec = SIZES.get(key) ?? (key.startsWith("icon.mut.") ? [32, 0, "#cfe"] : undefined);
  if (!spec) {
    return null;
  }
  const [size, body, color] = spec;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }
  const r = body > 0 ? body / 2 : size * 0.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2;
      const dy = y + 0.5 - size / 2;
      const d = Math.hypot(dx, dy);
      if (d <= r) {
        ctx.fillStyle = d > r - 1 ? "#102020" : color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return {
    canvas,
    frameWidth: size,
    frameHeight: size,
    frames: 1,
    fps: 0,
    loop: false,
    bodyRadius: body / 2,
  };
}
