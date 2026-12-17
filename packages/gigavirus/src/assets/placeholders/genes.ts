import type { Sheet } from "./core.ts";
import { Glyph, pal } from "./glyph.ts";
import type { Pal } from "./glyph.ts";
import { capsule, circle, intersect, len, offset, polygon, union } from "./shade.ts";
import type { Sdf } from "./shade.ts";

type Pt = readonly [number, number];

const RIM = pal("#2e1f04", "#b8821a", "#e8b631", "#fff0a0");
const PLATE = pal("#03181a", "#0b3337", "#0e4246", "#15565a");
const GOLD = pal("#3a2604", "#d99a22", "#ffd45c", "#fff4c2");
const CREAM = pal("#2e2410", "#d9c9a6", "#fff3d6", "#ffffff");
const ROSE = pal("#3a0a1c", "#d0456a", "#f47a96", "#ffc4d2");

function ink(p: Pal): Pal {
  return [p[0], p[0], p[0], p[0]];
}

function box(x0: number, y0: number, x1: number, y1: number, rad = 0): Sdf {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2 - rad;
  const hy = (y1 - y0) / 2 - rad;
  return (x, y) => {
    const qx = Math.abs(x - cx) - hx;
    const qy = Math.abs(y - cy) - hy;
    return len(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
  };
}

function turned(sdf: Sdf, cx: number, cy: number, angle: number): Sdf {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    return sdf(cx + dx * c + dy * s, cy - dx * s + dy * c);
  };
}

function ring(cx: number, cy: number, r0: number, r1: number): Sdf {
  return (x, y) => {
    const d = len(x - cx, y - cy);
    return Math.max(d - r1, r0 - d);
  };
}

function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): Sdf {
  const base = ring(cx, cy, r0, r1);
  return (x, y) => {
    let a = Math.atan2(y - cy, x - cx);
    while (a < a0) {
      a += Math.PI * 2;
    }
    return a <= a1 ? base(x, y) : Math.max(base(x, y), 0.5);
  };
}

function hex(cx: number, cy: number, r: number): Sdf {
  return polygon(
    Array.from({ length: 6 }, (_, k): Pt => {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }),
  );
}

function stamp(g: Glyph, sdf: Sdf, p: Pal): void {
  g.add(offset(sdf, 1), ink(p), { flat: true });
  g.add(sdf, p);
}

function gene(draw: (g: Glyph) => void): () => Sheet {
  return () => {
    const g = new Glyph(32);
    g.add(box(1, 1, 31, 31, 6), RIM);
    g.add(box(3, 3, 29, 29, 4.5), PLATE, { sep: true });
    draw(g);
    return g.sheet(RIM[0]);
  };
}

const reinforced = gene((g) => {
  stamp(g, hex(16, 16, 10.5), GOLD);
  stamp(g, union(box(14.5, 10.5, 17.5, 21.5), box(10.5, 14.5, 21.5, 17.5)), CREAM);
});

const medium = gene((g) => {
  const flask = union(
    box(13, 7, 19, 13),
    offset(
      polygon([
        [13.5, 12],
        [18.5, 12],
        [23.5, 24],
        [8.5, 24],
      ]),
      1.5,
    ),
  );
  stamp(g, union(flask, box(11.5, 5, 20.5, 8, 1)), CREAM);
  g.add(
    intersect(offset(flask, -1.2), (_x, y) => 16.5 - y),
    GOLD,
    { sep: true },
  );
  g.dot(13, 20, GOLD[3]).dot(18, 22, GOLD[3]).dot(16, 18, GOLD[3]).dot(19, 19, GOLD[1]);
});

const quick = gene((g) => {
  stamp(g, union(box(14, 4.5, 18, 8), circle(16, 17.5, 10)), GOLD);
  g.add(circle(16, 17.5, 7.4), CREAM, { sep: true });
  g.add(
    polygon([
      [18, 11.5],
      [12.5, 18.5],
      [15.5, 18.5],
      [14, 23.5],
      [19.8, 16.3],
      [16.6, 16.3],
      [18.8, 11.5],
    ]),
    GOLD,
    { sep: true },
  );
});

function bracket(x: number, y: number, sx: number, sy: number): Sdf {
  return union(
    box(
      Math.min(x, x + sx * 7),
      Math.min(y, y + sy * 2.5),
      Math.max(x, x + sx * 7),
      Math.max(y, y + sy * 2.5),
    ),
    box(
      Math.min(x, x + sx * 2.5),
      Math.min(y, y + sy * 7),
      Math.max(x, x + sx * 2.5),
      Math.max(y, y + sy * 7),
    ),
  );
}

const headstart = gene((g) => {
  stamp(g, circle(16, 16, 6.2), GOLD);
  stamp(
    g,
    union(
      bracket(5.5, 5.5, 1, 1),
      bracket(26.5, 5.5, -1, 1),
      bracket(5.5, 26.5, 1, -1),
      bracket(26.5, 26.5, -1, -1),
    ),
    CREAM,
  );
});

function arrowHead(cx: number, cy: number, r: number, a: number, dir: number): Sdf {
  const tip: Pt = [cx + Math.cos(a + dir * 0.55) * r, cy + Math.sin(a + dir * 0.62) * r];
  const n: Pt = [Math.cos(a), Math.sin(a)];
  const bx = cx + n[0] * r;
  const by = cy + n[1] * r;
  return polygon([tip, [bx + n[0] * 3.6, by + n[1] * 4.4], [bx - n[0] * 4.4, by - n[1] * 4.4]]);
}

const reroll = gene((g) => {
  const arrows = union(
    arc(16, 16, 7, 10, Math.PI * 1.1, Math.PI * 1.76),
    arrowHead(16, 16, 8.5, Math.PI * 1.76, 1),
    arc(16, 16, 7, 10, Math.PI * 0.1, Math.PI * 0.76),
    arrowHead(16, 16, 8.5, Math.PI * 0.76, 1),
  );
  stamp(g, arrows, GOLD);
  stamp(g, box(12.5, 12.5, 19.5, 19.5, 1.5), CREAM);
  g.dot(14, 14, CREAM[0]).dot(16, 16, CREAM[0]).dot(17, 17, CREAM[0]);
});

const banish = gene((g) => {
  stamp(g, box(9, 5.5, 23, 26.5, 2), CREAM);
  g.add(hex(16, 16, 4.5), GOLD, { sep: true });
  stamp(g, union(capsule(10.5, 9.5, 21.5, 22.5, 1.5), capsule(21.5, 9.5, 10.5, 22.5, 1.5)), ROSE);
});

const wider = gene((g) => {
  [-0.44, -0.15, 0.15, 0.44].forEach((a, i) => {
    stamp(g, turned(box(13, 8.5, 19, 21, 1.5), 16, 29.5, a), i === 3 ? GOLD : CREAM);
  });
  for (const [x, y] of [
    [22, 13],
    [21, 14],
    [22, 14],
    [23, 14],
    [22, 15],
  ] as const) {
    g.dot(x, y, GOLD[0]);
  }
});

const primed = gene((g) => {
  stamp(g, capsule(9, 23, 4.5, 27.5, 0.6), CREAM);
  stamp(g, union(capsule(10, 22, 19, 13, 3.4), capsule(17.5, 10, 22, 14.5, 1.2)), CREAM);
  g.add(capsule(10.5, 21.5, 14.5, 17.5, 1.9), GOLD);
  stamp(g, union(capsule(19.5, 12.5, 23.5, 8.5, 1), capsule(21.5, 6, 26, 10.5, 1.3)), GOLD);
  stamp(
    g,
    polygon([
      [9, 4.5],
      [10, 8],
      [13.5, 9],
      [10, 10],
      [9, 13.5],
      [8, 10],
      [4.5, 9],
      [8, 8],
    ]),
    GOLD,
  );
});

function strand(phase: number): Sdf {
  const parts: Array<Sdf> = [];
  for (let i = 0; i < 16; i++) {
    const y0 = 6 + i * 1.3;
    const y1 = y0 + 1.3;
    parts.push(
      capsule(
        11 + Math.sin(y0 / 2.6 + phase) * 4,
        y0,
        11 + Math.sin(y1 / 2.6 + phase) * 4,
        y1,
        1.35,
      ),
    );
  }
  return union(...parts);
}

const splicer = gene((g) => {
  for (let y = 8; y <= 24; y += 4) {
    const x0 = 11 + Math.sin(y / 2.6) * 4;
    const x1 = 11 + Math.sin(y / 2.6 + Math.PI) * 4;
    if (Math.abs(x0 - x1) > 2.5) {
      g.add(capsule(x0, y, x1, y, 0.6), pal("#2e1f04", "#8a6418", "#8a6418", "#8a6418"), {
        flat: true,
      });
    }
  }
  g.add(strand(0), GOLD);
  g.add(strand(Math.PI), CREAM);
  const blades = union(capsule(21, 16, 13, 10, 1.7, 0.6), capsule(21, 16, 13, 22, 1.7, 0.6));
  stamp(
    g,
    union(
      blades,
      ring(24.5, 11.5, 1.3, 3),
      ring(24.5, 20.5, 1.3, 3),
      capsule(21, 16, 23, 13.5, 1),
      capsule(21, 16, 23, 18.5, 1),
    ),
    ROSE,
  );
  g.dot(21, 16, ROSE[3]);
});

function standIn(g: Glyph): void {
  g.add(
    polygon([
      [22, 3],
      [29, 3],
      [29, 10],
    ]),
    ROSE,
    { flat: true },
  );
}

const agility = gene((g) => {
  stamp(g, arc(16, 17, 6.5, 9.5, -Math.PI * 0.95, Math.PI * 0.35), CREAM);
  stamp(
    g,
    polygon([
      [19.5, 26.5],
      [27, 22],
      [20, 18.5],
    ]),
    GOLD,
  );
  standIn(g);
});

const repair = gene((g) => {
  stamp(g, ring(16, 17, 7.5, 10.5), GOLD);
  stamp(g, union(box(14.5, 11, 17.5, 23), box(10, 15.5, 22, 18.5)), CREAM);
  standIn(g);
});

export const GENES = {
  "icon.gene.agility": agility,
  "icon.gene.repair": repair,
  "icon.gene.reinforced": reinforced,
  "icon.gene.medium": medium,
  "icon.gene.quick": quick,
  "icon.gene.headstart": headstart,
  "icon.gene.reroll": reroll,
  "icon.gene.banish": banish,
  "icon.gene.wider": wider,
  "icon.gene.primed": primed,
  "icon.gene.splicer": splicer,
} satisfies Record<string, () => Sheet>;
