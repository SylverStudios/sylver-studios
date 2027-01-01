/** The parts of the page's text and charts that are read from the game. */
import { lettering } from "../../src/groove/brush.ts";
import { $, $$, make } from "./dom.ts";
import {
  BARS,
  chordName,
  FULL,
  loopSeconds,
  NIGHT_TEMPOS,
  noteName,
  RUNGS,
  songRanges,
  specInfo,
  TEMPOS,
  TIMING,
  YARD,
} from "./facts.ts";
import type { Range } from "./facts.ts";

/** Headings in the game's lettering, with their words kept for a screen reader. */
export function headings() {
  for (const node of $$("[data-pixel]")) {
    const content = node.textContent;
    const source = lettering(content, node.tagName === "H1" ? "#ffe680" : "#f7efd8");
    const image = make("img", { src: source.toDataURL(), alt: content });
    image.width = source.width * Number(node.dataset.pixel);
    node.replaceChildren(image);
  }
}

/** Said only while it is true of every note in the song. */
function keyOf() {
  const white = new Set([0, 2, 4, 5, 7, 9, 11]);
  const notes = YARD.chords.flatMap(({ root, pad, tune }) => [root, ...pad, ...tune]);
  return notes.every((midi) => white.has(midi % 12))
    ? "(A minor / C major: no sharps or flats)"
    : "";
}

/** How far the arrows go, leaving out the one held longbow that dips lower. */
function plucks() {
  const { low, high } = reach(["pluck", "pluck@3"]);
  return `${noteName(low)} to ${noteName(high)}`;
}

const share = (beats: number) => (beats === 0.25 ? "a quarter" : String(beats));

export function facts() {
  const found = new Map([
    ["chords", YARD.chords.map(chordName).join(" – ")],
    ["key", keyOf()],
    ["plucks", plucks()],
    ["tempos", TEMPOS.join(", ")],
    ["slowest", String(TEMPOS[0])],
    ["nightTempos", NIGHT_TEMPOS.join(", ")],
    ["bars", String(BARS)],
    ["full", String(FULL)],
    ["bass", String(RUNGS[0])],
    ["chordsAt", String(RUNGS[1])],
    ["melody", String(RUNGS[2])],
    ["window", share(TIMING.window)],
    ["first", loopSeconds(TEMPOS[1]).toFixed(3)],
  ]);
  for (const node of $$("[data-fact]")) {
    node.textContent = found.get(node.dataset.fact!)!;
  }
  $("#lengths").replaceChildren(
    ...TEMPOS.map((tempo) => {
      const row = make("tr");
      const seconds = loopSeconds(tempo);
      for (const text of [
        `${tempo} BPM`,
        seconds.toFixed(3),
        Math.round(seconds * 48_000).toLocaleString("en-US"),
      ]) {
        row.append(make("td", { textContent: text }));
      }
      return row;
    }),
  );
}

const HITS = [
  { name: "Arrow nock", what: "Wood tap", spec: "tap" },
  { name: "Arrow shot", what: "Plucked string and bow", spec: "pluck+bow" },
  { name: "Bow held", what: "Rings while the button is down", spec: "draw" },
  { name: "Shield up", what: "Leather and metal", spec: "plate" },
  { name: "Attack", what: "Small drum and metal ping", spec: "drum+tink" },
  { name: "Shield bang", what: "Deep drum and ping", spec: "knock+tink@2" },
  { name: "Miss", what: "Dull pat", spec: "thud" },
  { name: "Big combo", what: "Soft bell", spec: "bell@2" },
  { name: "Finisher", what: "Far-off cymbal and bells", spec: "shimmer+bell@0+bell@2+bell@3" },
];

/** The span of the range chart, in MIDI notes: C2 to C8. */
const LOW = 36;
const HIGH = 108;
const along = (midi: number) => (100 * (Math.min(HIGH, Math.max(LOW, midi)) - LOW)) / (HIGH - LOW);
const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);

/** Everything a set of the player's sounds reaches between them. */
function reach(specs: Array<string>): Range {
  const notes = specs
    .map((spec) => specInfo(spec, YARD))
    .flatMap(({ range }) => (range ? [range.low, range.high] : []));
  return { low: Math.min(...notes), high: Math.max(...notes) };
}

const struck = (voice: string): Range => {
  const note = midiOf(specInfo(voice, YARD).hz!);
  return { low: note, high: note };
};

export function ranges() {
  const song = songRanges(YARD);
  const rows = [
    { name: "Bass today", colour: "#ff9a3c", ...song.bass },
    { name: "Chords today", colour: "#7fd4ff", ...song.chords },
    { name: "Melody today", colour: "#ffe680", ...song.melody },
    { name: "Hit: pluck", colour: "#3cc7b2", ...reach(["pluck", "pluck@-3", "pluck@3"]) },
    { name: "Hit: ping", colour: "#3cc7b2", ...reach(["tink", "tink@3"]) },
    { name: "Hit: bell", colour: "#3cc7b2", ...reach(["bell@0", "bell@4"]) },
    { name: "Hit: deep drum", colour: "#f5b835", ...struck("knock") },
    { name: "Hit: drum", colour: "#f5b835", ...struck("drum") },
    { name: "Hit: shield", colour: "#f5b835", ...struck("plate") },
    { name: "Hit: wood", colour: "#f5b835", ...struck("tap") },
  ];
  const scale = make("div", { className: "range" });
  const track = make("div", { className: "track" });
  for (const midi of [48, 60, 72, 84, 96]) {
    const mark = make("i", { className: "scale", textContent: noteName(midi) });
    mark.style.left = `${along(midi)}%`;
    track.append(mark);
  }
  scale.append(make("span"), track);
  $("#ranges").replaceChildren(
    scale,
    ...rows.map(({ name, colour, low, high }) => {
      const row = make("div", { className: "range" });
      const line = make("div", { className: "track" });
      const bar = make("i");
      bar.style.left = `${along(low)}%`;
      bar.style.width = `${along(high) - along(low)}%`;
      bar.style.setProperty("--colour", colour);
      line.append(bar);
      line.title = `${noteName(Math.round(low))} to ${noteName(Math.round(high))}`;
      row.append(make("span", { textContent: name }), line);
      return row;
    }),
  );
}

export function hitList(play: (spec: string) => void) {
  $("#hits-list").replaceChildren(
    ...HITS.map(({ name, what, spec }) => {
      const { range, hz, seconds } = specInfo(spec, YARD);
      const pitch = range
        ? `Notes ${noteName(range.low)} to ${noteName(range.high)}`
        : `About ${hz} Hz`;
      const length = spec === "draw" ? `up to ${seconds} s` : `${seconds} s`;
      const row = make("div", { className: "hit" });
      const words = make("div");
      words.append(
        make("strong", { textContent: name }),
        make("small", { textContent: `${what}. ${pitch}, ${length}.` }),
      );
      const button = make("button", { type: "button", textContent: "▶ Hear" });
      button.setAttribute("aria-label", `Hear: ${name}`);
      button.addEventListener("click", () => play(spec));
      row.append(words, button);
      return row;
    }),
  );
}
