#!/usr/bin/env node
// GIGAVIRUS menu fit check. Loads the built game in headless Chrome at every size in a
// matrix, opens each menu and overlay, and fails when an interactive element lies outside
// the safe viewport (for a scrolling menu: when it can never be scrolled fully into view),
// when text is cut off by it, or when text overlaps other text, sits under a control it is
// not part of, runs out of the card that holds it, or is covered by a scene drawn on top
// (the HUD over a draft), and when text or whole-scale pixel art lands on a fractional
// number of device pixels per source pixel (local scale x containers x camera zoom).
// It also checks the first-input gate: a cold load without autoplay permission waits on
// the gate, one key press brings the title with its music already started, and a tab
// switch suspends and resumes the music without starting it twice.
// And it resizes the window with the title and then a long build open: the canvas must fill
// the window after every step, and the build must lay itself out again without overlaps.
//
//   vp build && vp preview --port 4173 &
//   node tools/menu-fit.mjs [--url http://127.0.0.1:4173] [--out DIR] [--sizes a,b]
//                           [--menus a,b] [--workers N] [--no-gate] [--no-resize] [--steer stick|fixed|drag]
//
// Needs Chrome or Chromium ($CHROME, else google-chrome / chromium on PATH) and no npm
// packages: it speaks the DevTools protocol over the WebSocket built into Node 22+. WebGL
// runs on SwiftShader, so expect about a minute per size. Screenshots go to --out (default
// menu-fit-out/), one per menu and size (plus __end for a scrolled menu), with report.json.

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FEATS } from "../src/sim/meta/feats.ts";
import { GENES, maxLevel } from "../src/sim/meta/genes.ts";
import { MUTATIONS } from "../src/sim/mutations.ts";
import { SPECIES } from "../src/sim/species.ts";

const SPECIES_IDS = Object.keys(SPECIES);
const FEAT_IDS = FEATS.map((f) => f.id);
const GENE_LEVELS = GENES.map((g) => [g.id, maxLevel(g)]);
// A long run's build: sixteen mutations at full stacks.
const LONG_RUN = MUTATIONS.slice(0, 16).flatMap((m) => Array(m.maxStacks).fill(m.id));
// The unlock whose feat has the longest copy.
const UNLOCK_FEAT = (() => {
  const f = [...FEATS].sort((a, b) => b.desc.length - a.desc.length)[0];
  return [f.unlocks, f.id];
})();

export const SIZES = {
  "320x480": { w: 320, h: 480, dpr: 2, touch: true, safe: [20, 0, 0, 0] },
  "390x844": { w: 390, h: 844, dpr: 3, touch: true, safe: [47, 0, 34, 0] },
  "844x390": { w: 844, h: 390, dpr: 3, touch: true, safe: [0, 47, 21, 47] },
  "1093x964": { w: 1093, h: 964, dpr: 2, touch: false, safe: [0, 0, 0, 0] },
  "1093x964@1": { w: 1093, h: 964, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1107x906": { w: 1107, h: 906, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1093x600": { w: 1093, h: 600, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1920x1080": { w: 1920, h: 1080, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "2560x1300": { w: 2560, h: 1300, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  zoom125: { w: 874, h: 771, dpr: 2.5, touch: false, safe: [0, 0, 0, 0] },
  zoom150: { w: 729, h: 643, dpr: 3, touch: false, safe: [0, 0, 0, 0] },
  "zoom125@1": { w: 874, h: 771, dpr: 1.25, touch: false, safe: [0, 0, 0, 0] },
  "zoom150@1": { w: 729, h: 643, dpr: 1.5, touch: false, safe: [0, 0, 0, 0] },
  "1280x720": { w: 1280, h: 720, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1536x730": { w: 1536, h: 730, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1366x650": { w: 1366, h: 650, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1366x768": { w: 1366, h: 768, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1440x790": { w: 1440, h: 790, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1440x900": { w: 1440, h: 900, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "1728x990": { w: 1728, h: 990, dpr: 1, touch: false, safe: [0, 0, 0, 0] },
  "320x568": { w: 320, h: 568, dpr: 2, touch: true, safe: [0, 0, 0, 0] },
  "393x681": { w: 393, h: 681, dpr: 2, touch: true, safe: [0, 0, 0, 0] },
  "852x393": { w: 852, h: 393, dpr: 2, touch: true, safe: [0, 0, 0, 0] },
};

const VETERAN = {
  version: 3,
  stats: {
    runs: 14,
    bestScore: 182_340,
    wins: 1,
    deaths: 13,
    totalEaten: 5000,
    bossesDevoured: 6,
    bestFrenzy: 31,
    stagesCleared: 6,
    dnaEarned: 400,
  },
  meta: {
    dna: 64,
    onboardingDone: true,
    dashed: true,
    resistance: 2,
    resistanceMax: 3,
    strain: "phage",
    strains: ["classic", "phage", "spore"],
    genes: { membrane: 1, medium: 2, quick: 1 },
    feats: ["frenzy_fiend", "untouchable"],
    seenUnlocks: [],
    seenSpecies: ["mote", "coccus", "bacillus", "vibrio", "paramecium", "amoeba", "rotifer"],
  },
};

// Everything unlocked, bought and seen.
const FULL = {
  ...VETERAN,
  meta: {
    ...VETERAN.meta,
    dna: 1234,
    resistance: 3,
    strain: "classic",
    strains: ["classic", "phage", "spore", "prion"],
    seenSpecies: SPECIES_IDS,
    feats: FEAT_IDS,
    genes: Object.fromEntries(GENE_LEVELS),
    records: [1_182_340, 640_112, 212_004, 98_310, 4210].map((score, i) => ({
      score,
      strain: ["prion", "phage", "spore", "classic", "classic"][i],
      resistance: 3 - Math.min(i, 3),
      stages: Math.max(0, 3 - i),
      victory: i === 0,
      seed: 1000 + i,
      dna: 40,
    })),
  },
};

const POOR = { ...VETERAN, meta: { ...VETERAN.meta, dna: 5 } };

const FIRST_LOSS = {
  version: 3,
  stats: { runs: 1, deaths: 1, totalEaten: 120 },
  meta: {
    dna: 20,
    onboardingDone: true,
    dashed: true,
    genes: {},
    seenSpecies: ["mote", "coccus", "bacillus"],
  },
};

const FRESH = {
  ...FIRST_LOSS,
  stats: { runs: 0, deaths: 0 },
  meta: { ...FIRST_LOSS.meta, dna: 0 },
};

const G = "window.__gigavirus";
const PLAY = `(async () => {
  const g = ${G};
  g.scene.getScene("Title").play();
  for (let i = 0; i < 300 && !g.scene.isActive("Play"); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 3000));
})()`;
const PAUSE = `${G}.scene.getScene("Play").autoPause()`;

const summary = (outcome) => [
  PLAY,
  `${G}.scene.getScene("Play").finish("${outcome}")`,
  `(async () => {
      const end = Date.now() + 12000;
      while (Date.now() < end) {
        const s = ${G}.scene.getScene("Summary");
        if (s && s.sys.isActive()) {
          s.revealQueue = [];
          if (s.revealing && s.advanceReveal) s.advanceReveal();
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    })()`,
];
const SUMMARY = summary("defeat");
const reveal = (unlock) => [
  PLAY,
  `${G}.scene.getScene("Play").finish("defeat")`,
  `new Promise((r) => setTimeout(r, 5000)).then(() => {
        const s = ${G}.scene.getScene("Summary");
        s.revealQueue = [${JSON.stringify(unlock)}];
        s.nextReveal();
      })`,
];
// Select the cell whose detail text runs lowest.
const longest = (scene) => `(() => {
        const s = ${G}.scene.getScene("${scene}");
        let best = 0;
        let low = -1;
        const walk = (o) => {
          if (o.type === "BitmapText" && o.text !== "FULLY SPLICED") low2 = Math.max(low2, o.getBounds().bottom);
          for (const c of o.list ?? []) walk(c);
        };
        let low2 = 0;
        for (let i = 0; i < s.cells.length; i++) {
          s.select(i, false);
          low2 = 0;
          walk(s.detail);
          if (low2 > low) {
            low = low2;
            best = i;
          }
        }
        s.select(best, false);
      })()`;
// Deal the three offers with the longest copy.
const LONG_OFFERS = `(() => {
  const sim = ${G}.scene.getScene("Play").sim;
  const roll = sim.rollDraft.bind(sim);
  const seen = new Map();
  for (let i = 0; i < 60; i++) for (const d of roll()) seen.set(d.id, d);
  const long = [...seen.values()].sort((a, b) => b.short.length - a.short.length).slice(0, 3);
  sim.rollDraft = () => long;
})()`;
const grant = (ids) => `(() => {
  const p = ${G}.scene.getScene("Play");
  for (const id of ${JSON.stringify(ids)}) p.debugGrant(id);
})()`;

// Each menu: the save it needs and the page-side steps that open it from a settled title.
export const MENUS = {
  "title-fresh": { save: null, steps: [] },
  title: { save: VETERAN, steps: [] },
  settings: { save: VETERAN, steps: [`${G}.scene.getScene("Title").openSettings()`] },
  genebank: { save: VETERAN, steps: [`${G}.scene.getScene("Title").go("GeneBank")`] },
  strains: { save: VETERAN, steps: [`${G}.scene.getScene("Title").go("Strains")`] },
  codex: { save: VETERAN, steps: [`${G}.scene.getScene("Title").go("Codex")`] },
  "codex-creatures": {
    save: VETERAN,
    steps: [
      `${G}.scene.getScene("Title").go("Codex")`,
      `${G}.scene.getScene("Codex").showTab("creatures", true)`,
    ],
  },
  "codex-feats": {
    save: VETERAN,
    steps: [
      `${G}.scene.getScene("Title").go("Codex")`,
      `${G}.scene.getScene("Codex").showTab("feats", true)`,
    ],
  },
  "codex-records": {
    save: VETERAN,
    steps: [
      `${G}.scene.getScene("Title").go("Codex")`,
      `${G}.scene.getScene("Codex").showTab("records", true)`,
    ],
  },
  "genebank-next": { save: POOR, steps: [`${G}.scene.getScene("Title").go("GeneBank")`] },
  "genebank-first": { save: FIRST_LOSS, steps: [`${G}.scene.getScene("Title").go("GeneBank")`] },
  "genebank-long": {
    save: VETERAN,
    steps: [
      `${G}.scene.getScene("Title").go("GeneBank")`,
      // Select the gene whose detail text runs longest.
      `(() => {
        const s = ${G}.scene.getScene("GeneBank");
        let best = 0;
        let low = -1;
        for (let i = 0; i < s.cells.length; i++) {
          s.select(i, false);
          for (const o of s.detail.list) {
            if (o.type === "BitmapText" && o.text !== "FULLY SPLICED" && o.getBounds().bottom > low) {
              low = o.getBounds().bottom;
              best = i;
            }
          }
        }
        s.select(best, false);
        return best;
      })()`,
    ],
  },
  "genebank-full": { save: FULL, steps: [`${G}.scene.getScene("Title").go("GeneBank")`] },
  "title-full": { save: FULL, steps: [] },
  "strains-fresh": { save: FRESH, steps: [`${G}.scene.getScene("Title").go("Strains")`] },
  "strains-full": { save: FULL, steps: [`${G}.scene.getScene("Title").go("Strains")`] },
  "codex-long": {
    save: FULL,
    steps: [`${G}.scene.getScene("Title").go("Codex")`, longest("Codex")],
  },
  "codex-creatures-long": {
    save: FULL,
    steps: [
      `${G}.scene.getScene("Title").go("Codex")`,
      `${G}.scene.getScene("Codex").showTab("creatures", true)`,
      longest("Codex"),
    ],
  },
  "codex-feats-full": {
    save: FULL,
    steps: [
      `${G}.scene.getScene("Title").go("Codex")`,
      `${G}.scene.getScene("Codex").showTab("feats", true)`,
    ],
  },
  "codex-records-full": {
    save: FULL,
    steps: [
      `${G}.scene.getScene("Title").go("Codex")`,
      `${G}.scene.getScene("Codex").showTab("records", true)`,
    ],
  },
  pause: { save: VETERAN, steps: [PLAY, PAUSE] },
  "build-long": {
    save: VETERAN,
    steps: [PLAY, grant(LONG_RUN), PAUSE, `${G}.scene.getScene("Pause").openBuild()`],
  },
  build: { save: VETERAN, steps: [PLAY, PAUSE, `${G}.scene.getScene("Pause").openBuild()`] },
  "pause-settings": {
    save: VETERAN,
    steps: [PLAY, PAUSE, `${G}.scene.getScene("Pause").openSettings()`],
  },
  draft: { save: VETERAN, steps: [PLAY, `${G}.scene.getScene("Play").startDraft()`], settle: 2500 },
  "draft-long": {
    save: VETERAN,
    steps: [PLAY, LONG_OFFERS, `${G}.scene.getScene("Play").startDraft()`],
    settle: 2500,
  },
  evolution: {
    save: VETERAN,
    steps: [
      PLAY,
      `(async () => {
        const p = ${G}.scene.getScene("Play");
        p.onOutbreak(p.sim.player.x, p.sim.player.y, 40);
        for (let i = 0; i < 300 && !${G}.scene.isActive("Draft"); i++) await new Promise((r) => setTimeout(r, 100));
      })()`,
    ],
    settle: 2500,
  },
  summary: { save: VETERAN, steps: SUMMARY, settle: 1500 },
  "summary-win": { save: VETERAN, steps: summary("victory"), settle: 1500 },
  "summary-first": { save: FRESH, steps: SUMMARY, settle: 1500 },
  "summary-unlock": {
    save: VETERAN,
    steps: reveal({ kind: "strain", strain: "prion" }),
    settle: 1500,
  },
  "summary-unlock-mutation": {
    save: VETERAN,
    steps: reveal({ kind: "mutation", mutation: UNLOCK_FEAT[0], feat: UNLOCK_FEAT[1] }),
    settle: 1500,
  },
  "summary-unlock-resistance": {
    save: VETERAN,
    steps: reveal({ kind: "resistance", level: 3 }),
    settle: 1500,
  },
};

// Page-side probe: every interactive object in an active scene, mapped through the camera
// that draws it. A scene with a scrolling MenuView is probed at each scroll stop, and an
// object passes when it is fully inside the safe viewport at one of them.
const PROBE = `((safe) => {
  const g = window.__gigavirus;
  const W = g.scale.width;
  const H = g.scale.height;
  const [st, sr, sb, sl] = safe;
  const inside = (b) => b.x >= sl - 1 && b.y >= st - 1 && b.x + b.w <= W - sr + 1 && b.y + b.h <= H - sb + 1;
  const rootOf = (o) => { let r = o; while (r.parentContainer) r = r.parentContainer; return r; };
  const camFor = (scene, o) => {
    const cams = scene.cameras.cameras;
    const r = rootOf(o);
    for (let i = cams.length - 1; i >= 0; i--) if (r.willRender(cams[i])) return cams[i];
    return null;
  };
  const toScreen = (cam, o, b) => {
    const r = rootOf(o);
    const fx = r.scrollFactorX ?? 1;
    const fy = r.scrollFactorY ?? 1;
    const ox = cam.width * cam.originX;
    const oy = cam.height * cam.originY;
    const f = (wx, wy) => [(wx - cam.scrollX * fx - ox) * cam.zoom + ox + cam.x, (wy - cam.scrollY * fy - oy) * cam.zoom + oy + cam.y];
    const [x0, y0] = f(b.x, b.y);
    const [x1, y1] = f(b.right, b.bottom);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  // Containers are measured by their drawn children, leaving out additive glows, as the
  // game's MenuView does.
  const ink = (o) => {
    if (o.type !== "Container") return o.getBounds();
    let r = null;
    for (const c of o.list) {
      if (!c.active || c.visible === false || !c.getBounds) continue;
      if (c.type === "Graphics" || c.type === "ParticleEmitter" || c.blendMode === 1) continue;
      const b = ink(c);
      if (!b || b.width <= 0 || b.height <= 0) continue;
      r = r
        ? { x: Math.min(r.x, b.x), y: Math.min(r.y, b.y), right: Math.max(r.right, b.right), bottom: Math.max(r.bottom, b.bottom) }
        : { x: b.x, y: b.y, right: b.right, bottom: b.bottom };
      r.width = r.right - r.x;
      r.height = r.bottom - r.y;
    }
    return r || o.getBounds();
  };
  const visible = (o) => {
    for (let p = o; p; p = p.parentContainer) {
      if (!p.active || p.visible === false || (typeof p.alpha === "number" && p.alpha <= 0.02)) return false;
    }
    return true;
  };
  // The box a sized container declares (its hit area), on screen.
  const sized = (cam, o) => {
    if (o.type !== "Container" || !(o.width > 0 && o.height > 0)) return null;
    const m = o.getWorldTransformMatrix();
    const p0 = m.transformPoint(-o.width / 2, -o.height / 2);
    const p1 = m.transformPoint(o.width / 2, o.height / 2);
    return toScreen(cam, o, { x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), right: Math.max(p0.x, p1.x), bottom: Math.max(p0.y, p1.y) });
  };
  // Device pixels per font or art pixel: local scale x container scales x camera zoom.
  // The canvas is already at device resolution, so DPR is inside the local scale.
  const effective = (cam, o) => {
    let k = cam.zoom;
    for (let p = o; p; p = p.parentContainer) k *= p.scaleX;
    return k;
  };
  const collect = (scene, art = false) => {
    const items = [];
    const texts = [];
    const pics = [];
    const panels = [];
    const icons = [];
    const scales = [];
    let id = 0;
    let ord = 0;
    let shade = -1;
    const visit = (o, owner) => {
      if (!visible(o)) return;
      ord++;
      if (o.type === "Rectangle" && o.fillAlpha * o.alpha >= 0.5 && o.displayWidth >= W * 0.98 && o.displayHeight >= H * 0.98) shade = ord;
      const cam = camFor(scene, o);
      let inner = owner;
      if (cam && o.getBounds) {
        if (o.input && o.input.enabled) {
          const s = (o.bg && sized(cam, o)) || toScreen(cam, o, ink(o));
          if (!(s.w >= W * 0.98 && s.h >= H * 0.98)) {
            const label = String((o.label && o.label.text) || o.text || o.name || o.type).slice(0, 32);
            items.push({ id: ++id, label, ord, ...s });
            inner = { id, label, box: sized(cam, o) };
          }
        } else if (o.type === "BitmapText" && o.text) {
          const b = o.getBounds();
          const tail = /[gjpqy,()]/.test(o.text) ? 0 : 5;
          const ink = { x: b.x, y: b.y + 3 * o.scaleY, right: b.right - o.scaleX, bottom: b.bottom - tail * o.scaleY };
          const box = o.parentContainer;
          const chip = !!box && box.list.length === 2 && box.list[0].type === "Graphics";
          if (chip) Object.assign(ink, { x: b.x - o.scaleX, y: b.y - o.scaleY, right: b.right + o.scaleX, bottom: b.bottom + o.scaleY });
          texts.push({ chip, k: effective(cam, o), low: tail === 0, label: o.text.slice(0, 32), owner, ord, ...toScreen(cam, o, b), ink: toScreen(cam, o, ink) });
          scales.push({ label: o.text.slice(0, 32), k: effective(cam, o) });
        } else if (art && (o.type === "Image" || o.type === "Sprite") && o.blendMode !== 1) {
          const s = toScreen(cam, o, o.getBounds());
          if (s.w > 0 && s.h > 0 && !(s.w >= W * 0.98 && s.h >= H * 0.98)) pics.push({ label: o.texture.key, ...s });
        }
        if (o.type === "NineSlice" && o.texture.key !== "ui.portrait.frame") {
          panels.push({ label: o.texture.key, ord, edge: 2 * effective(cam, o), ...toScreen(cam, o, o.getBounds()) });
        }
        if ((o.type === "Image" || o.type === "Sprite") && o.blendMode !== 1) {
          const s = toScreen(cam, o, o.getBounds());
          if (s.w > 0 && s.w < W * 0.3) icons.push({ label: o.texture.key, owner, ord, ...s });
        }
        if ((o.type === "Image" || o.type === "Sprite" || o.type === "NineSlice") && o.blendMode !== 1 && Number.isInteger(o.scaleX) && o.texture) {
          scales.push({ label: o.texture.key, k: effective(cam, o) });
        }
      }
      if (o.list) for (const c of o.list) visit(c, inner);
    };
    for (const o of scene.children.list) visit(o, null);
    return { items, texts, pics, panels, icons, scales, shade };
  };
  // Text that overlaps other text, sits under a control it does not belong to, or runs out
  // of the bottom or sides of the card that holds it. Text is measured by its ink (the line
  // box less the 3 font px above the capitals, the 1 px after the last glyph and, without
  // descenders, the 5 px below the baseline), and edges may touch by up to 2 px.
  const T = 2;
  const cross = (a, b) =>
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > T && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > T;
  // A modal shade (a full-screen dim drawn over the menu) hides what is under it.
  const overlaps = ({ items: allItems, texts: allTexts, panels, icons, shade }) => {
    const items = allItems.filter((x) => x.ord > shade);
    const texts = allTexts.filter((x) => x.ord > shade);
    const found = [];
    texts.forEach((a, i) => {
      for (const b of texts.slice(i + 1)) {
        if (cross(a.ink, b.ink) && !(a.label === b.label && Math.abs(a.x - b.x) < 8 && Math.abs(a.y - b.y) < 8)) {
          found.push({ kind: "text", a: a.label, b: b.label });
        }
        // Lines above each other keep 3 font px between their capitals.
        const [up, down] = a.ink.y <= b.ink.y ? [a, b] : [b, a];
        const gap = down.ink.y - up.ink.y - up.ink.h;
        const across = Math.min(up.ink.x + up.ink.w, down.ink.x + down.ink.w) - Math.max(up.ink.x, down.ink.x);
        if (!up.chip && !down.chip && !up.low && across > T && gap > -T && gap < 3 * Math.min(up.k, down.k) - 0.5) {
          found.push({ kind: "tight", a: a.label, b: b.label + " gap " + gap.toFixed(1) });
        }
      }
      for (const it of items) {
        if (it.id !== (a.owner && a.owner.id) && cross(a.ink, it)) found.push({ kind: "under", a: a.label, b: it.label });
      }
      const box = a.owner && a.owner.box;
      const k = a.ink;
      if (box && (k.x < box.x - T || k.x + k.w > box.x + box.w + T || k.y + k.h > box.y + box.h + T)) {
        found.push({ kind: "spill", a: a.label, b: a.owner.label });
      }
      // The panel or button face under the text's middle: the text stays off its frame.
      const mx = k.x + k.w / 2;
      const my = k.y + k.h / 2;
      const over = (p) => p.ord < a.ord && p.ord > shade && mx > p.x && mx < p.x + p.w && my > p.y && my < p.y + p.h;
      const face = panels.filter(over).pop();
      if (face && !a.chip) {
        const e = face.edge - 0.5;
        const gap = Math.min(k.x - face.x, face.x + face.w - k.x - k.w, k.y - face.y, face.y + face.h - k.y - k.h);
        if (gap < e) found.push({ kind: "frame", a: a.label, b: face.label + " gap " + gap.toFixed(1) });
      }
      // Text keeps off the icon beside it. A stack count sits on its icon's corner.
      for (const p of icons) {
        const mine = (a.owner && a.owner.id) === (p.owner && p.owner.id);
        if (mine && !(a.chip && a.ord > p.ord) && !/^(mob|body|player)[.]/.test(p.label) && p.ord > shade && !/^x?[0-9]$/.test(a.label) && cross(k, p)) found.push({ kind: "icon", a: a.label, b: p.label });
      }
    });
    return found;
  };
  const out = { W, H, scenes: [], views: [], items: [], texts: [], overlaps: [], fractional: [] };
  for (const scene of g.scene.getScenes(true)) {
    const key = scene.sys.settings.key;
    out.scenes.push(key);
    const view = scene.data && scene.data.get("menuView");
    const stops = [null];
    if (view) {
      out.views.push({ scene: key, zoom: view.zoom, scrollable: view.scrollable, range: view.scrollRange });
      if (view.scrollable) {
        const [a, b] = view.scrollRange;
        const n = Math.max(2, Math.ceil((b - a) / (H * 0.4)) + 1);
        stops.length = 0;
        for (let i = 0; i < n; i++) stops.push(a + ((b - a) * i) / (n - 1));
      }
    }
    const seen = new Map();
    const seenText = new Map();
    const keep = (map) => (it, i) => {
      const prev = map.get(i);
      if (!prev || (!prev.ok && inside(it))) map.set(i, { ...it, ok: inside(it) });
    };
    for (const [n, stop] of stops.entries()) {
      if (stop !== null) view.scrollTo(stop);
      const found = collect(scene);
      if (n === 0) for (const o of overlaps(found)) out.overlaps.push({ scene: key, ...o });
      if (n === 0 && key !== "Play") {
        for (const x of found.scales) {
          if (Math.abs(x.k - Math.round(x.k)) > 0.01) out.fractional.push({ scene: key, label: x.label, k: Math.round(x.k * 1000) / 1000 });
        }
      }
      found.items.forEach(keep(seen));
      found.texts.forEach(keep(seenText));
    }
    if (view && view.scrollable) view.scrollTo(view.scrollRange[0]);
    for (const it of seen.values()) out.items.push({ scene: key, ...it });
    for (const it of seenText.values()) out.texts.push({ scene: key, ...it });
  }
  // Text and controls a non-menu scene draws over a menu (the HUD over a draft, say) must
  // stay clear of the menu's own text and controls.
  const active = g.scene.getScenes(true);
  const isMenu = (s) => !!(s.data && s.data.get("menuView"));
  const boxes = ({ items, texts, pics }) => [...items, ...pics, ...texts.map((t) => ({ label: t.label, ...t.ink }))];
  active.forEach((menu, i) => {
    if (!isMenu(menu)) return;
    const under = boxes(collect(menu));
    for (const top of active.slice(i + 1)) {
      if (isMenu(top)) continue;
      const tkey = top.sys.settings.key;
      for (const a of boxes(collect(top, true))) {
        for (const b of under) {
          if (cross(a, b)) out.overlaps.push({ scene: menu.sys.settings.key, kind: "covered", a: b.label, b: tkey + ": " + a.label });
        }
      }
    }
  });
  return out;
})`;

function findChrome() {
  if (process.env.CHROME) {
    return process.env.CHROME;
  }
  for (const c of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("which", [c], { encoding: "utf8" }).trim();
    } catch {
      continue;
    }
  }
  throw new Error("Chrome not found: set CHROME");
}

async function launch(autoplay) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gv-fit-"));
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${dir}`,
    "--no-sandbox",
    "--no-first-run",
    "--hide-scrollbars",
    "--mute-audio",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ];
  if (autoplay) {
    args.push("--autoplay-policy=no-user-gesture-required");
  }
  args.push("about:blank");
  const proc = spawn(findChrome(), args, { stdio: ["ignore", "ignore", "pipe"] });
  const url = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Chrome did not start")), 30_000);
    proc.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on("exit", () => reject(new Error("Chrome exited")));
  });
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let next = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) {
        p.reject(new Error(msg.error.message));
      } else {
        p.resolve(msg.result);
      }
      return;
    }
    for (const l of listeners) {
      l(msg);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const close = () => {
    ws.close();
    proc.once("exit", () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
    proc.kill();
  };
  return { send, listeners, close };
}

const sleep = (ms) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });

const say = (line) => process.stdout.write(`${line}\n`);

// Software WebGL is slow at phone and Retina sizes, so past the title nothing is drawn until a
// screenshot needs it (window.__draw), and the game clock and tweens follow wall time
// (smoothStep off, no tween lag skipping): menus settle on time at a fraction of the CPU.
const FRAME_MS = 40;

async function openPage(browser, size, save, extra = "") {
  const { browserContextId } = await browser.send("Target.createBrowserContext");
  const { targetId } = await browser.send("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => browser.send(m, p, sessionId);
  const errors = [];
  const listener = (msg) => {
    if (msg.sessionId !== sessionId) {
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      errors.push(d.exception?.description ?? d.text);
    }
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
    }
  };
  browser.listeners.add(listener);
  await s("Page.enable");
  await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", {
    width: size.w,
    height: size.h,
    deviceScaleFactor: size.dpr,
    mobile: size.touch,
  });
  if (size.touch) {
    await s("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  }
  const [t, r, b, l] = size.safe;
  const store = save
    ? `localStorage.setItem("gigavirus.save.v3", ${JSON.stringify(JSON.stringify(save))});`
    : `localStorage.removeItem("gigavirus.save.v3"); localStorage.removeItem("gigavirus.save");`;
  const source = `(() => {
    try { ${store} } catch {}
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => setTimeout(() => raf(cb), ${FRAME_MS});
    setInterval(() => {
      const g = window.__gigavirus;
      if (!g || !g.loop) return;
      g.loop.smoothStep = false;
      if (!g.scene.drawn) {
        g.scene.drawn = g.scene.render;
        g.scene.render = (r) => {
          if (window.__draw !== false) g.scene.drawn(r);
          g.scene.isProcessing = false;
        };
      }
      for (const sc of g.scene.scenes) if (sc.tweens) sc.tweens.maxLag = 1e9;
    }, 10);
    const st = document.createElement("style");
    st.textContent = "#safe-probe{padding:${t}px ${r}px ${b}px ${l}px !important}";
    const attach = () => (document.head || document.documentElement).appendChild(st);
    if (document.documentElement) {
      attach();
    } else {
      new MutationObserver((_, obs) => {
        if (document.documentElement) {
          obs.disconnect();
          attach();
        }
      }).observe(document, { childList: true });
    }
    ${extra}
  })()`;
  await s("Page.addScriptToEvaluateOnNewDocument", { source });
  const evaluate = async (expression) => {
    const res = await s("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error(d.exception?.description ?? d.text);
    }
    return res.result.value;
  };
  const waitFor = async (expression, timeout = 90_000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        if (await evaluate(expression)) {
          return;
        }
      } catch {
        // page still loading
      }
      await sleep(200);
    }
    throw new Error(`timed out waiting for ${expression.slice(0, 80)}`);
  };
  const shot = async (file) => {
    const f0 = await evaluate(`(window.__draw = true, ${G}.loop.frame)`);
    await waitFor(`${G}.loop.frame >= ${f0 + 3}`, 30_000);
    const { data } = await s("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    await evaluate("window.__draw = false");
  };
  const close = async () => {
    browser.listeners.delete(listener);
    await browser.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
  };
  return { s, evaluate, waitFor, shot, close, errors };
}

const SETTLED = `${G} && ${G}.scene.isActive("Title") && !${G}.scene.isActive("Transition")`;
// Headless frames are slow and Phaser skips tween time on long frames, so wait for every
// finite tween in the running scenes to finish before probing.
const QUIET = `${G}.scene.getScenes(true).every((s) => s.tweens.getTweens().every((t) =>
  t.isDestroyed() || t.loop === -1 || t.data.some((d) => d.repeat === -1)))`;
const IDLE = `!${G}.scene.isActive("Transition")`;
const NOISE = /404|Failed to load resource|AudioContext/;

// A scene change is queued until the next game step, so let a few frames pass before
// waiting for any transition to finish.
async function settle(page) {
  const f0 = await page.evaluate(`${G}.loop.frame`);
  await page.waitFor(`${G}.loop.frame >= ${f0 + 4}`, 30_000);
  await page.waitFor(IDLE, 60_000);
}

async function runMenu(browser, opts, sizeKey, menuKey) {
  const size = SIZES[sizeKey];
  const menu = MENUS[menuKey];
  const save =
    opts.steer && menu.save
      ? { ...menu.save, settings: { ...menu.save.settings, touchSteer: opts.steer } }
      : menu.save;
  const page = await openPage(browser, size, save);
  try {
    const t0 = Date.now();
    await page.s("Page.navigate", { url: `${opts.url}/?debug=1&overlay=0` });
    await page.waitFor(`${G} && ${G}.scene.isActive("Preload")`);
    const tPre = Date.now() - t0;
    await page.waitFor(SETTLED);
    if (process.env.FIT_TIMING) {
      say(`  timing ${sizeKey} ${menuKey}: preload ${tPre} ms, title ${Date.now() - t0} ms`);
    }
    await page.evaluate("window.__draw = false");
    await sleep(1200);
    for (const step of menu.steps) {
      await page.evaluate(`Promise.resolve(${step}).then(() => true)`);
      await settle(page);
    }
    await sleep(menu.settle ?? 1400);
    await page.waitFor(QUIET, 8000).catch(() => {});
    await sleep(300);
    const safe = JSON.stringify(size.safe.map((v) => v * size.dpr));
    const probe = await page.evaluate(`${PROBE}(${safe})`);
    const base = path.join(opts.out, `${menuKey}__${sizeKey}`);
    await page.shot(`${base}.png`);
    if (probe.views.some((v) => v.scrollable)) {
      await page.evaluate(`(() => {
        for (const s of ${G}.scene.getScenes(true)) {
          const v = s.data && s.data.get("menuView");
          if (v && v.scrollable) v.scrollTo(v.scrollRange[1]);
        }
      })()`);
      await sleep(400);
      await page.shot(`${base}__end.png`);
    }
    return {
      size: sizeKey,
      menu: menuKey,
      items: probe.items.length,
      views: probe.views,
      scenes: probe.scenes,
      bad: probe.items.filter((i) => !i.ok),
      clipped: probe.texts.filter((i) => !i.ok),
      overlaps: probe.overlaps,
      fractional: probe.fractional,
      errors: page.errors.filter((e) => !NOISE.test(e)),
    };
  } finally {
    await page.close();
  }
}

const MUSIC_COUNTER = `
  window.__musicStarts = 0;
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    if (this.loop && this.buffer && this.buffer.duration > 20) window.__musicStarts++;
    return start.apply(this, a);
  };
  let hidden = false;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  window.__setHidden = (h) => { hidden = h; document.dispatchEvent(new Event("visibilitychange")); };
`;

async function gateCheck(opts) {
  const browser = await launch(false);
  const results = [];
  try {
    for (const sizeKey of ["390x844", "1093x964"]) {
      const page = await openPage(browser, SIZES[sizeKey], VETERAN, MUSIC_COUNTER);
      const r = { size: sizeKey };
      try {
        await page.s("Page.navigate", { url: `${opts.url}/?debug=1&overlay=0` });
        await page.waitFor(
          `!!(${G} && ${G}.scene.isActive("Preload") && ${G}.scene.getScene("Preload").prompt)`,
        );
        await sleep(2500);
        r.titleBeforeInput = await page.evaluate(`${G}.scene.isActive("Title")`);
        r.musicBeforeInput = await page.evaluate("window.__musicStarts");
        await page.shot(path.join(opts.out, `gate__${sizeKey}.png`));
        const key = { key: "a", code: "KeyA", windowsVirtualKeyCode: 65 };
        await page.s("Input.dispatchKeyEvent", { type: "keyDown", text: "a", ...key });
        await page.s("Input.dispatchKeyEvent", { type: "keyUp", ...key });
        await page.waitFor(SETTLED, 60_000);
        await sleep(1500);
        r.musicAtTitle = await page.evaluate("window.__musicStarts");
        await page.evaluate("window.__setHidden(true)");
        await sleep(800);
        await page.evaluate("window.__setHidden(false)");
        await sleep(1500);
        r.musicAfterTabSwitch = await page.evaluate("window.__musicStarts");
        r.errors = page.errors.filter((e) => !NOISE.test(e));
        r.ok =
          !r.titleBeforeInput &&
          r.musicBeforeInput === 0 &&
          r.musicAtTitle === 1 &&
          r.musicAfterTabSwitch === 1 &&
          r.errors.length === 0;
      } catch (error) {
        r.ok = false;
        r.error = String(error.message ?? error);
      } finally {
        await page.close();
      }
      results.push(r);
      say(`gate ${sizeKey}: ${r.ok ? "ok" : "FAIL"} ${JSON.stringify(r)}`);
    }
  } finally {
    browser.close();
  }
  return results;
}

// Each run starts at the first size and steps through the rest, at one pixel density.
const RESIZES = [
  {
    name: "desktop 1x",
    dpr: 1,
    touch: false,
    steps: ["1366x768", "1920x1080", "1366x650", "1280x720"],
  },
  { name: "desktop 2x", dpr: 2, touch: false, steps: ["1366x768", "1536x730", "1280x720"] },
  { name: "phone", dpr: 2, touch: true, steps: ["393x681", "852x393", "393x681"] },
];

async function resizeCheck(opts) {
  const browser = await launch(true);
  const results = [];
  try {
    for (const run of RESIZES) {
      const at = (key) => ({ ...SIZES[key], dpr: run.dpr, touch: run.touch });
      const page = await openPage(browser, at(run.steps[0]), VETERAN);
      const r = { run: run.name, wrong: [] };
      const stepThrough = async (menu) => {
        for (const key of run.steps.slice(1)) {
          const { w, h, dpr, touch } = at(key);
          await page.s("Emulation.setDeviceMetricsOverride", {
            width: w,
            height: h,
            deviceScaleFactor: dpr,
            mobile: touch,
          });
          await sleep(1000);
          await settle(page);
          await page.waitFor(QUIET, 8000).catch(() => {});
          const got = await page.evaluate(`(() => {
            const c = document.querySelector("canvas");
            const b = c.getBoundingClientRect();
            return [c.width, c.height, b.width, b.height].map(Math.round).join(" ");
          })()`);
          const want = [w * dpr, h * dpr, w, h].join(" ");
          if (got !== want) {
            r.wrong.push(`${menu} ${key}: canvas ${got}, not ${want}`);
          }
          const probe = await page.evaluate(`${PROBE}([0, 0, 0, 0])`);
          for (const x of probe.overlaps) {
            r.wrong.push(`${menu} ${key}: ${x.kind} ${x.a} / ${x.b}`);
          }
        }
      };
      try {
        await page.s("Page.navigate", { url: `${opts.url}/?debug=1&overlay=0` });
        await page.waitFor(SETTLED);
        await page.evaluate("window.__draw = false");
        await stepThrough("title");
        for (const step of MENUS["build-long"].steps) {
          await page.evaluate(`Promise.resolve(${step}).then(() => true)`);
          await settle(page);
        }
        await stepThrough("build-long");
        r.wrong.push(...page.errors.filter((e) => !NOISE.test(e)));
      } catch (error) {
        r.wrong.push(String(error.message ?? error));
      } finally {
        await page.close();
      }
      r.ok = r.wrong.length === 0;
      results.push(r);
      say([`resize ${run.name}: ${r.ok ? "ok" : "FAIL"}`, ...r.wrong.slice(0, 12)].join("\n   "));
    }
  } finally {
    browser.close();
  }
  return results;
}

function describe(r) {
  const views = r.views
    .map((v) => `${v.scene} zoom ${v.zoom.toFixed(2)}${v.scrollable ? " scroll" : ""}`)
    .join(", ");
  const lines = [
    `${r.size} ${r.menu}: ${r.items} targets, ${r.bad.length} outside, ${r.clipped.length} clipped texts, ${r.overlaps.length} overlaps, ${r.fractional.length} fractional` +
      (views ? ` [${views}]` : "") +
      (r.errors.length ? `, errors: ${r.errors.slice(0, 2).join(" | ")}` : ""),
  ];
  for (const x of r.bad) {
    lines.push(
      `   OUT ${x.scene} ${JSON.stringify(x.label)} x=${Math.round(x.x)} y=${Math.round(x.y)} w=${Math.round(x.w)} h=${Math.round(x.h)}`,
    );
  }
  for (const x of r.clipped) {
    lines.push(
      `   CLIP ${x.scene} ${JSON.stringify(x.label)} y=${Math.round(x.y)} h=${Math.round(x.h)}`,
    );
  }
  for (const x of r.overlaps) {
    lines.push(
      `   ${x.kind.toUpperCase()} ${x.scene} ${JSON.stringify(x.a)} / ${JSON.stringify(x.b)}`,
    );
  }
  for (const x of r.fractional) {
    lines.push(`   FRACTIONAL ${x.scene} ${JSON.stringify(x.label)} x${x.k}`);
  }
  return lines.join("\n");
}

const note = (checks) => (checks.length ? (checks.every((c) => c.ok) ? "ok" : "FAIL") : "skipped");

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : def;
  };
  const opts = {
    url: opt("url", "http://127.0.0.1:4173").replace(/\/$/, ""),
    out: opt("out", "menu-fit-out"),
    sizes: (opt("sizes", "") || Object.keys(SIZES).join(",")).split(","),
    menus: (opt("menus", "") || Object.keys(MENUS).join(",")).split(","),
    workers: Math.max(1, Number(opt("workers", "1"))),
    gate: !args.includes("--no-gate"),
    resize: !args.includes("--no-resize"),
    steer: opt("steer", ""),
  };
  fs.mkdirSync(opts.out, { recursive: true });
  const jobs = [];
  for (const sizeKey of opts.sizes) {
    for (const menuKey of opts.menus) {
      jobs.push([sizeKey, menuKey]);
    }
  }
  const report = [];
  const worker = async () => {
    const browser = await launch(true);
    try {
      while (jobs.length) {
        const [sizeKey, menuKey] = jobs.shift();
        try {
          const r = await runMenu(browser, opts, sizeKey, menuKey);
          report.push(r);
          say(describe(r));
        } catch (error) {
          report.push({ size: sizeKey, menu: menuKey, failed: String(error.message ?? error) });
          say(`${sizeKey} ${menuKey}: FAILED ${error.message ?? error}`);
        }
      }
    } finally {
      browser.close();
    }
  };
  await Promise.all(Array.from({ length: opts.workers }, worker));
  const gate = opts.gate ? await gateCheck(opts) : [];
  const resize = opts.resize ? await resizeCheck(opts) : [];
  report.sort((a, b) => `${a.menu} ${a.size}`.localeCompare(`${b.menu} ${b.size}`));
  fs.writeFileSync(
    path.join(opts.out, "report.json"),
    JSON.stringify({ menus: report, gate, resize }, null, 2),
  );
  const failed = report.filter(
    (r) =>
      r.failed ||
      r.bad.length > 0 ||
      r.clipped.length > 0 ||
      r.overlaps.length > 0 ||
      r.fractional.length > 0 ||
      r.errors.length > 0,
  );
  say(
    `\n${report.length} menu checks, ${failed.length} failing; gate ${note(gate)}; resize ${note(resize)}`,
  );
  process.exitCode = failed.length || [...gate, ...resize].some((c) => !c.ok) ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
