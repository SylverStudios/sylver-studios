/** The bar timeline: blocks one after another, their layers on top of each other. */
import { blockAt, PIECES } from "./blocks.ts";
import type { Block, Kind } from "./blocks.ts";
import { $, $$, make } from "./dom.ts";
import { LAYERS } from "./picture.ts";
import { ALL, DRUMS, upTo } from "./songs.ts";

const START: Array<Block> = [
  { kind: "count", layers: DRUMS },
  { kind: "yard", layers: DRUMS },
  { kind: "yard", layers: upTo(1) },
  { kind: "yard", layers: ALL },
  { kind: "night", layers: ALL },
];

const isKind = (value: string | undefined): value is Kind => Object.hasOwn(PIECES, value ?? "");

export function createBoard(reset: () => void) {
  /** Changed in place, so that a sequence that is playing follows it from the next bar. */
  const blocks: Array<Block> = [];
  let chosen = 0;

  function fill() {
    blocks.splice(
      0,
      blocks.length,
      ...START.map(({ kind, layers }): Block => ({ kind, layers: [...layers] })),
    );
    chosen = 0;
  }

  function draw() {
    let bar = 1;
    $("#blocks").replaceChildren(
      ...blocks.map((block, index) => {
        const piece = PIECES[block.kind];
        const node = make("div", { className: `block ${piece.status}` });
        node.dataset.kind = block.kind;
        node.style.setProperty("--bars", String(piece.bars));
        const title = make("button", { type: "button", className: "title" });
        title.textContent = piece.bars === 1 ? "Count" : piece.name;
        title.setAttribute("aria-label", `${piece.name}, block ${index + 1}`);
        title.setAttribute("aria-pressed", String(index === chosen));
        title.addEventListener("click", () => {
          chosen = index;
          draw();
        });
        node.append(title);
        for (const { name, colour, layer } of LAYERS) {
          const cell = make("button", { type: "button", className: "cell" });
          cell.dataset.layer = String(layer);
          cell.style.setProperty("--colour", colour);
          cell.disabled = !piece.layered;
          cell.setAttribute("aria-label", `${name} in ${piece.name}`);
          cell.setAttribute("aria-pressed", String(piece.layered ? block.layers[layer] : !layer));
          cell.addEventListener("click", () => {
            block.layers[layer] = !block.layers[layer];
            chosen = index;
            draw();
          });
          node.append(cell);
        }
        const last = bar + piece.bars - 1;
        const label = piece.bars === 1 ? String(bar) : `${bar}–${last}`;
        node.append(make("span", { className: "bars", textContent: label }));
        bar = last + 1;
        return node;
      }),
    );
    const block = blocks.at(chosen);
    const piece = block && PIECES[block.kind];
    $("#chosen").textContent = piece
      ? `Picked: ${piece.name}, ${piece.bars} ${piece.bars === 1 ? "bar" : "bars"}`
      : "Nothing here yet. Add a section below.";
    for (const button of $$<HTMLButtonElement>("[data-edit]")) {
      const { edit } = button.dataset;
      button.disabled =
        !piece ||
        (edit === "left" && chosen === 0) ||
        (edit === "right" && chosen === blocks.length - 1);
    }
  }

  function edit(what: string | undefined) {
    if (what === "left" || what === "right") {
      const to = chosen + (what === "left" ? -1 : 1);
      [blocks[chosen], blocks[to]] = [blocks[to], blocks[chosen]];
      chosen = to;
    } else if (what === "copy") {
      const { kind, layers } = blocks[chosen];
      blocks.splice(++chosen, 0, { kind, layers: [...layers] });
    } else {
      blocks.splice(chosen, 1);
      chosen = Math.max(0, Math.min(chosen, blocks.length - 1));
    }
    draw();
  }

  for (const button of $$("[data-edit]")) {
    button.addEventListener("click", () => edit(button.dataset.edit));
  }
  for (const button of $$("[data-add]")) {
    button.addEventListener("click", () => {
      const { add } = button.dataset;
      if (isKind(add)) {
        chosen = blocks.push({ kind: add, layers: [...ALL] }) - 1;
        draw();
        $("#timeline").scrollLeft = $("#timeline").scrollWidth;
      }
    });
  }
  $("#reset").addEventListener("click", () => {
    reset();
    fill();
    draw();
  });
  fill();
  draw();

  return {
    blocks,
    /** The line across the timeline, at the beat of a sequence that is playing. */
    follow(beat: number | null) {
      const found = beat === null ? null : blockAt(blocks, Math.max(0, Math.floor(beat / 4)));
      for (const [index, node] of $$(".block").entries()) {
        node.classList.toggle("playing", index === found?.index);
      }
      const head = $("#head");
      head.hidden = beat === null;
      if (beat !== null && found) {
        // Placed block by block: the count-in is drawn wider than its one bar.
        const node = $$(".block")[found.index];
        const into = Math.max(0, beat / 4 - found.start) / PIECES[found.block.kind].bars;
        head.style.left = `${node.offsetLeft + into * node.offsetWidth}px`;
      }
      return found;
    },
  };
}
