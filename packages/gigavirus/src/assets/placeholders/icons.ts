import type { Color, Sheet } from "./core.ts";
import { Glyph, pal } from "./glyph.ts";
import type { Pal } from "./glyph.ts";
import {
  capsule,
  circle,
  ellipse,
  intersect,
  len,
  line,
  polygon,
  smoothUnion,
  subtract,
  union,
} from "./shade.ts";
import type { Sdf } from "./shade.ts";

type Pt = readonly [number, number];

const CYAN = pal("#082b36", "#3fb8d8", "#9eeaf7", "#effdff");
const LIME = pal("#16330c", "#7cc63e", "#c0ef84", "#f3ffe0");
const TOXIC = pal("#0d3312", "#3fc246", "#8ff07a", "#e6ffd9");
const PINK = pal("#3b0b55", "#e85cff", "#ffb0f4", "#fff0fb");
const GOLD = pal("#3a2a06", "#e8b02a", "#ffe07a", "#fffbe0");
const AMBER = pal("#3a1a06", "#f08a2a", "#ffc27a", "#fff0dc");
const ROSE = pal("#3a0a1c", "#f06a8a", "#ffb3c4", "#fff0f3");
const VIOLET = pal("#1f0f4a", "#8c6cf0", "#c4b4ff", "#f3f0ff");
const SKY = pal("#0b1f4a", "#5c90f0", "#a8c8ff", "#eef4ff");
const BONE = pal("#1d2a30", "#a8bcc6", "#dfeaef", "#ffffff");
const TAN = pal("#2e2208", "#c9a25a", "#eed9a6", "#fff8e6");

function chain(pts: ReadonlyArray<Pt>, r0: number, r1 = r0): Sdf {
  const n = pts.length - 1;
  const parts = Array.from({ length: n }, (_, i) => {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const ra = r0 + ((r1 - r0) * i) / n;
    const rb = r0 + ((r1 - r0) * (i + 1)) / n;
    return {
      sdf: capsule(ax, ay, bx, by, ra, rb),
      cx: (ax + bx) / 2,
      cy: (ay + by) / 2,
      reach: len(bx - ax, by - ay) / 2 + Math.max(ra, rb),
    };
  });
  return (x, y) => {
    let best = Infinity;
    for (const p of parts) {
      if (len(x - p.cx, y - p.cy) - p.reach >= best) {
        continue;
      }
      best = Math.min(best, p.sdf(x, y));
    }
    return best;
  };
}

function sample(n: number, fn: (t: number) => Pt): Array<Pt> {
  return Array.from({ length: n + 1 }, (_, i) => fn(i / n));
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

function star(
  cx: number,
  cy: number,
  n: number,
  ro: number,
  ri: number,
  phase = -Math.PI / 2,
): Sdf {
  const pts: Array<Pt> = [];
  for (let k = 0; k < n * 2; k++) {
    const a = phase + (k * Math.PI) / n;
    const rr = k % 2 === 0 ? ro : ri;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return polygon(pts);
}

function rect(x0: number, y0: number, x1: number, y1: number): Sdf {
  return polygon([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);
}

function chevron(x: number, y0: number, y1: number, depth: number, thick: number): Sdf {
  const mid = (y0 + y1) / 2;
  return polygon([
    [x, y0],
    [x + depth, mid],
    [x, y1],
    [x - thick, y1 - thick],
    [x + depth - thick * 1.2, mid],
    [x - thick, y0 + thick],
  ]);
}

function ink(g: Glyph, pts: ReadonlyArray<Pt>, c: Color): void {
  for (let i = 0; i < pts.length - 1; i++) {
    line(g.r, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], c);
  }
}

function icon(draw: (g: Glyph) => Pal): () => Sheet {
  return () => {
    const g = new Glyph(32);
    const main = draw(g);
    return g.sheet(main[0]);
  };
}

const flagella = icon((g) => {
  for (const [k, spread] of [
    [0, -6],
    [1, 0],
    [2, 6],
  ] as const) {
    g.add(
      chain(
        sample(24, (t) => [
          17 - t * 14,
          16 + (k - 1) * 3 + spread * t + Math.sin(t * Math.PI * 2.4 + k) * 2.2 * t,
        ]),
        1.5,
        0.7,
      ),
      CYAN,
    );
  }
  g.add(circle(21.5, 16, 7), CYAN);
  g.dot(19, 12, CYAN[3]).dot(18, 13, CYAN[3]);
  return CYAN;
});

const cilia = icon((g) => {
  for (let k = 0; k < 7; k++) {
    const a = Math.PI + 0.32 + (k * (Math.PI - 0.64)) / 6;
    const x0 = 16 + Math.cos(a) * 12;
    const y0 = 27 + Math.sin(a) * 12;
    const x1 = 16 + Math.cos(a + 0.18) * 18.5;
    const y1 = 27 + Math.sin(a + 0.18) * 18.5;
    g.add(capsule(x0, y0, x1, y1, 1.1, 0.8), LIME);
  }
  g.add(
    intersect(ring(16, 27, 8.5, 13), (_x, y) => y - 29),
    LIME,
  );
  return LIME;
});

const enzymes = icon((g) => {
  g.add(
    smoothUnion(
      2,
      circle(13, 20, 8.5),
      polygon([
        [5.5, 17],
        [20.5, 17],
        [13, 3],
      ]),
    ),
    TOXIC,
  );
  g.add(circle(25, 9, 3.3), TOXIC);
  g.add(circle(25.5, 18.5, 2.3), TOXIC);
  g.add(circle(20.5, 4.5, 1.6), TOXIC);
  ink(
    g,
    [
      [8, 18],
      [8, 22],
      [10, 25],
    ],
    TOXIC[3],
  );
  return TOXIC;
});

function hexPts(cx: number, cy: number, r: number): Array<Pt> {
  return Array.from({ length: 6 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  });
}

const capsid = icon((g) => {
  const outer = hexPts(16, 16, 14);
  g.add(polygon(outer), PINK);
  g.add(polygon(hexPts(16, 16, 6.5)), PINK, { sep: true });
  const inner = hexPts(16, 16, 7.4);
  outer.forEach((p, k) =>
    ink(g, [inner[k], [p[0] + (16 - p[0]) * 0.1, p[1] + (16 - p[1]) * 0.1]], PINK[0]),
  );
  return PINK;
});

const twitch = icon((g) => {
  g.add(
    polygon([
      [20, 2],
      [7, 18],
      [14.5, 18],
      [10.5, 30],
      [25, 13],
      [17.5, 13],
      [22.5, 2],
    ]),
    GOLD,
  );
  return GOLD;
});

const chemotaxis = icon((g) => {
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    const tipX = 16 - sx * 7;
    const tipY = 16 - sy * 7;
    g.add(capsule(16 - sx * 13.5, 16 - sy * 13.5, tipX - sx * 2, tipY - sy * 2, 1.3), SKY);
    g.add(
      polygon([
        [tipX + sx * 0.5, tipY + sy * 0.5],
        [tipX - sx * 6, tipY - sy * 0.5],
        [tipX - sx * 0.5, tipY - sy * 6],
      ]),
      SKY,
    );
  }
  g.add(circle(16, 16, 3.6), GOLD);
  return SKY;
});

const metabolism = icon((g) => {
  g.add(rect(13.5, 2.5, 18.5, 5.5), AMBER);
  g.add(rect(15, 5, 17, 8), AMBER);
  g.add(circle(16, 18, 12), AMBER);
  g.add(circle(16, 18, 8.4), BONE, { sep: true });
  g.add(capsule(16, 18, 20.5, 12.5, 1.2, 0.9), AMBER, { sep: true });
  g.add(circle(16, 18, 1.8), AMBER);
  g.dot(16, 11, BONE[1]).dot(23, 18, BONE[1]).dot(16, 25, BONE[1]).dot(9, 18, BONE[1]);
  return AMBER;
});

const receptor = icon((g) => {
  g.add(capsule(4, 28.5, 28, 28.5, 1.8), BONE);
  g.add(capsule(16, 27, 16, 17, 2.4), VIOLET);
  g.add(capsule(16, 17.5, 8, 8, 2.3), VIOLET);
  g.add(capsule(16, 17.5, 24, 8, 2.3), VIOLET);
  g.add(circle(7.5, 6.5, 3.4), VIOLET);
  g.add(circle(24.5, 6.5, 3.4), VIOLET);
  return VIOLET;
});

const lysis = icon((g) => {
  g.add(subtract(circle(21, 21.5, 9), circle(12.5, 13.5, 6.5)), ROSE);
  g.dot(15, 24, ROSE[1]).dot(23, 16, ROSE[1]).dot(25, 25, ROSE[3]).dot(20, 27, ROSE[1]);
  const left = sample(12, (t) => [3 + 8.5 * t * t, 3 + 19 * t] as const);
  const right = sample(12, (t) => [16 - 4.6 * t, 3 + 19 * t] as const).reverse();
  g.add(polygon([...left, ...right]), BONE);
  g.add(capsule(2.5, 3, 18, 3, 2.2), ROSE);
  return ROSE;
});

function auraGap(x: number, y: number): number {
  const s = ((Math.atan2(y - 16, x - 16) + Math.PI) / (Math.PI * 2)) * 8;
  return Math.abs(s - Math.floor(s) - 0.5) < 0.12 ? 0.5 : -0.5;
}

const aura = icon((g) => {
  g.add(intersect(ring(16, 16, 10, 13.5), auraGap), TOXIC);
  g.add(circle(16, 16, 5), TOXIC);
  g.dot(14, 14, TOXIC[3]);
  return TOXIC;
});

const spores = icon((g) => {
  g.add(ring(16, 16, 11, 12.2), BONE, { flat: true });
  g.add(circle(16, 16, 6), LIME);
  g.add(circle(16 + Math.cos(-0.6) * 11.6, 16 + Math.sin(-0.6) * 11.6, 3.4), GOLD);
  g.add(circle(16 + Math.cos(2.5) * 11.6, 16 + Math.sin(2.5) * 11.6, 3.4), GOLD);
  return LIME;
});

const regen = icon((g) => {
  g.add(
    union(
      circle(10.5, 11, 7),
      circle(21.5, 11, 7),
      polygon([
        [4, 14],
        [28, 14],
        [16, 28.5],
      ]),
    ),
    ROSE,
  );
  g.add(union(rect(9, 11.5, 23, 17.5), rect(13, 7.5, 19, 21.5)), BONE, { sep: true });
  return ROSE;
});

const molt = icon((g) => {
  g.add(
    intersect(ring(16, 16, 12.2, 14.2), (x, y) =>
      Math.floor(Math.atan2(y - 16, x - 16) * 2.6) % 2 === 0 ? -1 : 1,
    ),
    GOLD,
  );
  g.add(circle(16, 16, 8.5), TAN);
  ink(
    g,
    [
      [13, 8],
      [15, 12],
      [13, 15],
      [17, 18],
      [16, 21],
      [19, 24],
    ],
    TAN[0],
  );
  ink(
    g,
    [
      [17, 18],
      [21, 16],
    ],
    TAN[0],
  );
  return TAN;
});

const chainIcon = icon((g) => {
  g.add(capsule(7, 24, 16, 9, 1), BONE, { flat: true });
  g.add(capsule(16, 9, 25, 24, 1), BONE, { flat: true });
  for (const [x, y] of [
    [7, 24],
    [16, 9],
    [25, 24],
  ] as const) {
    g.add(circle(x, y, 4.6), VIOLET);
  }
  return VIOLET;
});

const secondWind = icon((g) => {
  g.add(chevron(7, 4, 28, 10, 4.2), CYAN);
  g.add(chevron(17, 4, 28, 10, 4.2), CYAN);
  return CYAN;
});

const sense = icon((g) => {
  g.add(intersect(circle(16, 25, 19), circle(16, -1, 19)), BONE);
  g.add(circle(16, 12, 5), GOLD, { sep: true });
  g.add(circle(16, 12, 2.2), pal("#1d2a30", "#1d2a30", "#1d2a30", "#1d2a30"));
  g.dot(14, 10, BONE[3]);
  g.add(capsule(5, 26, 22, 26, 1.5), SKY);
  g.add(
    polygon([
      [20.5, 21],
      [28.5, 26],
      [20.5, 31],
    ]),
    SKY,
  );
  return BONE;
});

const adrenaline = icon((g) => {
  g.add(
    union(
      polygon([
        [7.5, 5],
        [24.5, 5],
        [16.6, 16],
        [15.4, 16],
      ]),
      polygon([
        [15.4, 16],
        [16.6, 16],
        [24.5, 27],
        [7.5, 27],
      ]),
    ),
    BONE,
  );
  g.add(
    polygon([
      [10.5, 26.5],
      [21.5, 26.5],
      [16, 20],
    ]),
    GOLD,
    { sep: true },
  );
  g.add(
    polygon([
      [12, 7],
      [20, 7],
      [16, 12],
    ]),
    GOLD,
    { sep: true },
  );
  g.add(rect(5, 2.5, 27, 5.5), AMBER);
  g.add(rect(5, 26.5, 27, 29.5), AMBER);
  return AMBER;
});

const mitosis = icon((g) => {
  g.add(smoothUnion(1.6, circle(9, 16, 7.6), circle(23, 16, 7.6)), LIME);
  const nucleus = pal("#16330c", "#4f8f22", "#6fb83a", "#a4e070");
  g.add(circle(8.5, 15.5, 3.4), nucleus);
  g.add(circle(23.5, 15.5, 3.4), nucleus);
  return LIME;
});

const gigantism = icon((g) => {
  g.add(circle(12.5, 19, 10.5), PINK);
  g.add(circle(12.5, 19, 4.5), PINK, { sep: true });
  g.add(capsule(25.5, 28, 25.5, 11, 1.8), LIME);
  g.add(
    polygon([
      [20, 12.5],
      [25.5, 3],
      [31, 12.5],
    ]),
    LIME,
  );
  return PINK;
});

const parasite = icon((g) => {
  g.add(ring(20, 5.5, 1.6, 3.6), BONE);
  g.add(capsule(20, 9, 20, 19, 2), BONE);
  g.add(arc(13.5, 19, 4.5, 8.5, 0, Math.PI), BONE);
  g.add(
    polygon([
      [5, 19.5],
      [9, 19.5],
      [9, 13],
      [3, 15.5],
    ]),
    BONE,
  );
  return BONE;
});

const singularity = icon((g) => {
  g.add(
    chain(
      sample(60, (t) => {
        const a = t * Math.PI * 4.2;
        const rr = 2.5 + t * 11.5;
        return [16 + Math.cos(a) * rr, 16 + Math.sin(a) * rr];
      }),
      1.2,
      2.1,
    ),
    VIOLET,
  );
  g.add(circle(16, 16, 2.4), pal("#1f0f4a", "#1f0f4a", "#1f0f4a", "#1f0f4a"));
  return VIOLET;
});

const dormant = icon((g) => {
  g.add(ellipse(16, 16, 13, 8.5, -0.9), TAN);
  ink(
    g,
    sample(10, (t) => [8.5 + t * 15, 25 - t * 18 + Math.sin(t * Math.PI) * 2.5]),
    TAN[1],
  );
  g.dot(12, 13, TAN[0]).dot(20, 20, TAN[0]).dot(17, 10, TAN[0]).dot(13, 21, TAN[0]);
  g.dot(10, 12, TAN[3]).dot(11, 11, TAN[3]);
  return TAN;
});

const hypermutation = icon((g) => {
  for (let y = 5; y <= 27; y += 4) {
    const x0 = 16 + Math.sin(y / 4.4) * 8;
    const x1 = 16 - Math.sin(y / 4.4) * 8;
    if (Math.abs(x0 - x1) > 4) {
      g.add(capsule(x0, y, x1, y, 0.7), BONE, { flat: true });
    }
  }
  g.add(
    chain(
      sample(30, (t) => [16 + Math.sin((3 + t * 26) / 4.4) * 8, 3 + t * 26]),
      1.7,
    ),
    PINK,
  );
  g.add(
    chain(
      sample(30, (t) => [16 - Math.sin((3 + t * 26) / 4.4) * 8, 3 + t * 26]),
      1.7,
    ),
    CYAN,
  );
  return PINK;
});

const overdrive = icon((g) => {
  g.add(
    smoothUnion(
      2.5,
      circle(19, 22, 7.5),
      polygon([
        [12, 21],
        [25, 18],
        [24, 2],
      ]),
      polygon([
        [11.5, 22],
        [17, 17],
        [12.5, 9],
      ]),
      polygon([
        [21, 16],
        [26.5, 21],
        [29.5, 10],
      ]),
    ),
    AMBER,
  );
  g.add(
    smoothUnion(
      1.5,
      circle(19, 24, 3.8),
      polygon([
        [15.5, 23],
        [22.5, 22],
        [20.5, 12.5],
      ]),
    ),
    GOLD,
  );
  for (const [y, x0, x1] of [
    [10, 2, 8],
    [16, 1, 6.5],
    [22, 2, 7.5],
  ] as const) {
    g.add(capsule(x0, y, x1, y, 1.2), AMBER);
  }
  return AMBER;
});

const apex = icon((g) => {
  g.add(
    polygon([
      [5, 13],
      [5, 3.5],
      [10.5, 8],
      [16, 2],
      [21.5, 8],
      [27, 3.5],
      [27, 13],
    ]),
    GOLD,
  );
  g.add(rect(4, 16, 28, 30), ROSE);
  g.add(rect(7, 19.5, 25, 27), pal("#3a0a1c", "#5a1430", "#5a1430", "#5a1430"), { sep: true });
  for (let k = 0; k < 4; k++) {
    const x = 7.5 + k * 4.5;
    g.add(
      polygon([
        [x, 19],
        [x + 4.5, 19],
        [x + 2.25, 23.5],
      ]),
      BONE,
    );
    g.add(
      polygon([
        [x, 27.5],
        [x + 4.5, 27.5],
        [x + 2.25, 23],
      ]),
      BONE,
    );
  }
  return GOLD;
});

function virion(g: Glyph, x: number, y: number): void {
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    g.add(circle(x + Math.cos(a) * 5.3, y + Math.sin(a) * 5.3, 1.4), PINK);
  }
  g.add(circle(x, y, 4), PINK);
}

const swarm = icon((g) => {
  virion(g, 9.5, 10);
  virion(g, 22.5, 11);
  virion(g, 15.5, 22.5);
  return PINK;
});

const tail = icon((g) => {
  g.add(
    chain(
      [
        [6, 16],
        [14, 16],
        [19, 12],
        [26, 6],
      ],
      2.2,
      1.2,
    ),
    TAN,
  );
  g.add(
    chain(
      [
        [14, 16],
        [20, 21],
        [26, 27],
      ],
      1.8,
      1.1,
    ),
    TAN,
  );
  g.add(circle(6, 16, 4), ROSE, { sep: true });
  g.add(circle(26, 6, 2), ROSE);
  g.add(circle(26, 27, 2), ROSE);
  return TAN;
});

const pup = icon((g) => {
  g.add(
    chain(
      [
        [5, 25],
        [11, 21],
        [16, 19],
      ],
      1.1,
      1.1,
    ),
    PINK,
  );
  g.add(circle(9, 26, 4.5), PINK);
  g.add(circle(21, 14, 8.5), PINK, { sep: true });
  g.add(circle(22.5, 12.5, 3.5), ROSE, { sep: true });
  return PINK;
});

const payload = icon((g) => {
  g.add(arc(16, 16, 12.5, 14.5, -Math.PI * 0.95, -Math.PI * 0.05), AMBER);
  g.add(circle(16, 18, 9.5), PINK);
  g.add(circle(12.5, 16.5, 3), AMBER, { sep: true });
  g.add(circle(19.5, 15, 2.4), AMBER, { sep: true });
  g.add(circle(17, 21.5, 2), AMBER, { sep: true });
  return AMBER;
});

const rush = icon((g) => {
  g.add(star(13, 17, 10, 11, 8, 0), PINK);
  g.add(circle(13, 17, 6.5), PINK, { sep: true });
  g.add(
    polygon([
      [19, 12],
      [25.5, 15.5],
      [19, 19],
    ]),
    BONE,
    { sep: true },
  );
  g.add(circle(27, 10, 3.5), LIME);
  return PINK;
});

const fever = icon((g) => {
  g.add(star(16, 16, 8, 14.5, 6), SKY);
  g.add(star(16, 16, 8, 8, 4.2, -Math.PI / 2 + Math.PI / 8), BONE, { sep: true });
  g.add(circle(16, 16, 3), GOLD);
  return SKY;
});

function shield(inset: number): Sdf {
  return polygon([
    [4 + inset, 3 + inset],
    [28 - inset, 3 + inset],
    [28 - inset, 15],
    [16, 29.5 - inset * 1.3],
    [4 + inset, 15],
  ]);
}

const titan = icon((g) => {
  g.add(shield(0), SKY);
  g.add(shield(3.2), SKY, { sep: true });
  g.add(shield(6.4), BONE, { sep: true });
  return SKY;
});

const hunger = icon((g) => {
  g.add(
    subtract(
      circle(14, 16, 12.5),
      polygon([
        [14, 16],
        [30, 5],
        [30, 27],
      ]),
    ),
    ROSE,
  );
  g.add(
    polygon([
      [19, 9.5],
      [23, 7.5],
      [21.5, 12.5],
    ]),
    BONE,
  );
  g.add(
    polygon([
      [19, 22.5],
      [23, 24.5],
      [21.5, 19.5],
    ]),
    BONE,
  );
  g.add(union(ring(23.5, 16, 1.2, 2.8), ring(28.5, 16, 1.2, 2.8)), GOLD);
  return ROSE;
});

const symbiosis = icon((g) => {
  g.add(ring(11.5, 16, 5.5, 9.2), LIME);
  g.add(ring(20.5, 16, 5.5, 9.2), CYAN, { sep: true });
  g.add(intersect(ring(11.5, 16, 5.5, 9.2), rect(14, 4, 22, 14)), LIME, { sep: true });
  return LIME;
});

const lysogeny = icon((g) => {
  g.add(ring(16, 16, 11.2, 13.6), VIOLET);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    g.add(circle(16 + Math.cos(a) * 6.4, 16 + Math.sin(a) * 6.4, 2.7), PINK, { sep: true });
  }
  g.add(circle(16, 16, 3.2), BONE, { sep: true });
  return PINK;
});

const unknown = icon((g) => {
  g.add(arc(16, 11, 4, 8.2, Math.PI * 0.95, Math.PI * 2.45), BONE);
  g.add(capsule(18.5, 17, 16, 20.5, 2.1), BONE);
  g.add(circle(16, 27, 2.6), BONE);
  return BONE;
});

export const ICONS = {
  "icon.mut.flagella": flagella,
  "icon.mut.cilia": cilia,
  "icon.mut.enzymes": enzymes,
  "icon.mut.capsid": capsid,
  "icon.mut.twitch": twitch,
  "icon.mut.chemotaxis": chemotaxis,
  "icon.mut.metabolism": metabolism,
  "icon.mut.receptor": receptor,
  "icon.mut.lysis": lysis,
  "icon.mut.aura": aura,
  "icon.mut.spores": spores,
  "icon.mut.regen": regen,
  "icon.mut.molt": molt,
  "icon.mut.chain": chainIcon,
  "icon.mut.second_wind": secondWind,
  "icon.mut.sense": sense,
  "icon.mut.adrenaline": adrenaline,
  "icon.mut.mitosis": mitosis,
  "icon.mut.gigantism": gigantism,
  "icon.mut.parasite": parasite,
  "icon.mut.singularity": singularity,
  "icon.mut.dormant": dormant,
  "icon.mut.hypermutation": hypermutation,
  "icon.mut.overdrive": overdrive,
  "icon.mut.apex": apex,
  "icon.mut.swarm": swarm,
  "icon.mut.fever": fever,
  "icon.mut.tail": tail,
  "icon.mut.pup": pup,
  "icon.mut.payload": payload,
  "icon.mut.rush": rush,
  "icon.mut.titan": titan,
  "icon.mut.hunger": hunger,
  "icon.mut.symbiosis": symbiosis,
  "icon.mut.lysogeny": lysogeny,
  "icon.mut.unknown": unknown,
} satisfies Record<string, () => Sheet>;
