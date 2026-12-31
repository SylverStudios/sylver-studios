import type { Line } from "../entries.ts";
import type { Edits } from "./hook.ts";
import type { Seen } from "./look.ts";
import type { Asked, Stage } from "./stage.ts";

/** The three sizes that every piece is looked at in. */
const SIZES = [
  { name: "Desktop, 1280 by 720", width: 1280, height: 720 },
  { name: "Phone, 390 by 664", width: 390, height: 664 },
  { name: "Small phone, 320 by 568", width: 320, height: 568 },
];
const PHONE = "@phone";
/** How long he has to stop typing for before the game draws it again, in milliseconds. */
const PAUSE = 180;
/** After so many pictures a preview loads again, because each one leaves a little behind in memory. */
const MOST = 150;

interface Wanted {
  line: Line;
  text: string;
  shot: string;
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** One size: the game in a frame of its own, and what became of the words in it. */
class Screen {
  readonly root = document.createElement("div");
  private readonly glass = document.createElement("div");
  private readonly frame = document.createElement("iframe");
  private readonly notes = document.createElement("ul");
  private readonly size: (typeof SIZES)[number];
  private readonly edits: () => Record<string, string>;
  private wanted: Wanted | null = null;
  private busy = false;
  private drawn = 0;
  /** What the frame was given as it loaded, of which some is never asked for again. */
  private loadedWith: Record<string, string> = {};
  /** How it came out before he touched it, by place and piece. */
  private readonly before = new Map<string, Seen>();
  private seen: Seen | null = null;

  constructor(size: (typeof SIZES)[number], edits: () => Record<string, string>) {
    this.size = size;
    this.edits = edits;
    this.root.className = "screen";
    const head = document.createElement("h3");
    const full = document.createElement("button");
    full.textContent = "Full size";
    full.addEventListener("click", () => {
      full.textContent = this.root.classList.toggle("large") ? "Back" : "Full size";
      this.fit();
    });
    head.append(size.name, full);
    this.glass.className = "glass";
    this.frame.title = size.name;
    this.frame.tabIndex = -1;
    this.frame.width = String(size.width);
    this.frame.height = String(size.height);
    this.glass.append(this.frame);
    this.root.append(head, this.glass, this.notes);
    new ResizeObserver(() => this.fit()).observe(this.root);
  }

  private get scale(): number {
    const large = this.root.classList.contains("large");
    return large
      ? Math.min(2, (innerWidth - 32) / this.size.width, (innerHeight - 100) / this.size.height)
      : this.root.clientWidth / this.size.width;
  }

  private fit(): void {
    const { scale } = this;
    this.glass.style.width = `${this.size.width * scale}px`;
    this.glass.style.height = `${this.size.height * scale}px`;
    this.frame.style.transform = `scale(${scale})`;
    this.outline();
  }

  private outline(): void {
    this.glass.querySelectorAll(".mark").forEach((each) => each.remove());
    const { seen } = this;
    if (!seen) {
      return;
    }
    const zoom = (this.size.width / seen.width) * this.scale;
    for (const { x, y, width, height } of seen.places.slice(0, 6)) {
      const mark = document.createElement("div");
      mark.className = "mark";
      Object.assign(mark.style, {
        left: `${x * zoom}px`,
        top: `${y * zoom}px`,
        width: `${width * zoom}px`,
        height: `${height * zoom}px`,
      });
      this.glass.append(mark);
    }
  }

  say(...words: ReadonlyArray<{ text: string; wrong?: boolean }>): void {
    this.notes.replaceChildren(
      ...words.map(({ text, wrong = false }) => {
        const each = document.createElement("li");
        each.textContent = text;
        each.classList.toggle("wrong", wrong);
        return each;
      }),
    );
  }

  /** Forgets what was asked for. */
  clear(why: string): void {
    this.wanted = null;
    this.seen = null;
    this.outline();
    this.say({ text: why });
  }

  /** Shows this as soon as it can. Whatever was asked for before that and has not begun is skipped. */
  async show(wanted: Wanted): Promise<void> {
    this.wanted = wanted;
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.root.classList.add("busy");
    while (this.wanted) {
      const now: Wanted = this.wanted;
      this.wanted = null;
      try {
        await this.draw(now);
      } catch (error) {
        this.seen = null;
        this.outline();
        this.say({
          text: `The game could not be brought to this: ${error instanceof Error ? error.message : error}`,
          wrong: true,
        });
      }
    }
    this.busy = false;
    this.root.classList.remove("busy");
  }

  /** A copy of what the preview says. The preview's own would keep all of it in memory after it loads again. */
  private async see(stage: Stage, asked: Asked, edits: Edits): Promise<Seen> {
    return structuredClone(await stage.show(asked, edits));
  }

  private async load(): Promise<Stage> {
    this.frame.contentWindow?.stage?.leave();
    this.drawn = 0;
    this.loadedWith = this.edits();
    const loaded = new Promise((resolve) => {
      this.frame.addEventListener("load", resolve, { once: true });
    });
    this.frame.src = `copy-stage.html?${Date.now()}`;
    await loaded;
    for (let i = 0; i < 2400; i++) {
      const { stage } = this.frame.contentWindow ?? {};
      if (stage) {
        return stage;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    }
    throw new Error("it never loaded");
  }

  private async draw({ line, text, shot }: Wanted): Promise<void> {
    const ready = this.drawn < MOST ? this.frame.contentWindow?.stage : undefined;
    let stage = ready ?? (await this.load());
    this.drawn += 1;
    const edits = this.edits();
    const { [line.id]: mine, ...others } = edits;
    const key = `${shot} ${line.id}`;
    const isOnce = (): boolean => this.frame.contentWindow?.copy.atLoad.has(line.id) ?? false;
    if (!this.before.has(key) && mine !== undefined && !isOnce()) {
      this.before.set(key, await this.see(stage, { shot, id: line.id, text: line.text }, others));
    }
    // What the game reads once as it loads is only read again if it loads again.
    if (isOnce() && this.loadedWith[line.id] !== mine) {
      stage = await this.load();
    }
    const seen = await this.see(stage, { shot, id: line.id, text }, edits);
    if (this.wanted) {
      return;
    }
    if (mine === undefined) {
      this.before.set(key, seen);
    }
    this.seen = seen;
    this.outline();
    this.report(seen, this.before.get(key));
  }

  private report(seen: Seen, before: Seen | undefined): void {
    const { places, under, lines, cut, scrolls, onPage, fills, staysMs, readMs } = seen;
    const { length: lost } = this.frame.contentWindow?.stopwatch.lost ?? [];
    const gaps =
      lost > 0
        ? [
            {
              text: `${lost === 1 ? "A picture" : `${lost} pictures`} of the game did not load, so this may look wrong. Load the page again. Your work is kept.`,
              wrong: true,
            },
          ]
        : [];
    if (under.length > 0) {
      this.say(
        {
          text: `These words cannot be read at this size, so nothing is marked. In front of them is ${under.join(" and ")}.`,
          wrong: true,
        },
        ...gaps,
      );
      return;
    }
    if (places.length === 0) {
      this.say({ text: "These words are not on the screen at this size." }, ...gaps);
      return;
    }
    const was =
      before && before.places.length > 0 && before.lines !== lines
        ? ` It was ${before.lines}.`
        : "";
    const full = fills === null ? null : Math.round(fills * 100);
    const wasFull = before?.fills ? Math.round(before.fills * 100) : full;
    this.say(
      ...gaps,
      { text: `${lines} ${lines === 1 ? "line" : "lines"}.${was}` },
      ...(cut ? [{ text: "Some of it is cut off.", wrong: true }] : []),
      ...(onPage ? [{ text: "Its page scrolls, and is turned to these words." }] : []),
      ...(scrolls
        ? [{ text: "The card is full, so he has to scroll for the rest.", wrong: true }]
        : full !== null
          ? [
              {
                text: `Its card takes ${full}% of the height it may have.${wasFull !== full ? ` It was ${wasFull}%.` : ""}`,
              },
            ]
          : []),
      ...(staysMs === null
        ? []
        : staysMs < readMs
          ? [
              {
                text: `Gone too soon: it is up for ${seconds(staysMs)}, and takes ${seconds(readMs)} to read.`,
                wrong: true,
              },
            ]
          : [{ text: `Up for ${seconds(staysMs)}. It takes ${seconds(readMs)} to read.` }]),
    );
  }
}

/** The previews, and the places that a piece can be looked at in. */
export class Screens {
  private readonly all: ReadonlyArray<Screen>;
  private readonly tabs = document.createElement("div");
  private place = 0;
  private timer = 0;

  constructor(root: HTMLElement, edits: () => Record<string, string>) {
    this.all = SIZES.map((size) => new Screen(size, edits));
    this.tabs.id = "places";
    const grid = document.createElement("div");
    grid.id = "screens";
    grid.append(...this.all.map((each) => each.root));
    root.append(this.tabs, grid);
  }

  /** Turns to another piece. It is looked at in the same kind of place as the last, if it has one. */
  look(line: Line, text: string): void {
    const last = this.tabs.querySelector("[aria-pressed=true]")?.textContent;
    this.place = Math.max(
      0,
      line.places.findIndex(({ name }) => name === last),
    );
    this.tabs.replaceChildren(
      ...line.places.map(({ name }, i) => {
        const tab = document.createElement("button");
        tab.textContent = name;
        tab.setAttribute("aria-pressed", String(i === this.place));
        tab.addEventListener("click", () => {
          this.place = i;
          [...this.tabs.children].forEach((each, j) =>
            each.setAttribute("aria-pressed", String(i === j)),
          );
          this.now?.();
        });
        return tab;
      }),
    );
    this.show(line, text);
  }

  type(line: Line, text: string): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.show(line, text), PAUSE);
  }

  private now: (() => void) | null = null;

  private show(line: Line, text: string): void {
    clearTimeout(this.timer);
    this.now = () => this.show(line, text);
    const { shot } = line.places[this.place] ?? {};
    this.all.forEach((screen, i) => {
      if (shot === undefined) {
        screen.clear(
          line.unseen
            ? "The previews never show this one. Beside its words it says why."
            : "The desk has no picture of this one.",
        );
      } else if (shot.endsWith(PHONE) && i === 0) {
        screen.clear("This place is only like this on a phone.");
      } else {
        void screen.show({ line, text, shot: shot.replace(PHONE, "") });
      }
    });
  }
}
