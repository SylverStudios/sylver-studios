import { parse } from "valibot";
import { DESK } from "./given-entries.ts";
import type { Alternate, Background, Quoted } from "../background.ts";
import type { Entry, Line } from "../entries.ts";
import { EXPORTED, holesIn, MARKS, quotesIn, tidy, isQuoteOf, wrongWith } from "../rules.ts";
import type { Exported, Mark } from "../rules.ts";
import { Screens } from "./screens.ts";

const KEY = "tmm2.copy-desk";
const ROW = 52;

const need = <T extends HTMLElement>(id: string): T => {
  const found = document.querySelector<T>(`#${id}`);
  if (!found) {
    throw new Error(`The page has no ${id}.`);
  }
  return found;
};

type Given = Readonly<Record<string, string | boolean | EventListener | undefined>>;
/** Makes an element. What begins with "on" listens. */
function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  given: Given = {},
  ...inside: ReadonlyArray<Node | string | null>
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  for (const [name, value] of Object.entries(given)) {
    if (typeof value === "function") {
      made.addEventListener(name.slice(2), value);
    } else if (value !== undefined && value !== false) {
      made.setAttribute(name, value === true ? "" : value);
    }
  }
  made.append(...inside.filter((each) => each !== null));
  return made;
}

// What he has written.

const lines = new Map(
  DESK.entries.flatMap((entry) => entry.lines.map((line) => [line.id, { line, entry }])),
);

function recall(): Record<string, Mark> {
  try {
    return parse(MARKS, JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}
let marks = recall();
const saved = need("saved");

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(marks));
    saved.textContent = "Saved in this browser";
    saved.className = "";
  } catch {
    saved.textContent =
      "This browser will not keep your work. Export it before you close the page.";
    saved.className = "bad";
  }
}
let saving = 0;
const saveSoon = (): void => {
  clearTimeout(saving);
  saving = window.setTimeout(() => {
    save();
    count();
    drawRows();
  }, 250);
};
addEventListener("pagehide", save);

const notes = new Map(DESK.notes.map((note) => [note.id, note]));
const notesOf = (line: Line): ReadonlyArray<Background> =>
  line.background.flatMap((id) => notes.get(id) ?? []);

type Status = "untouched" | "edited" | "flagged" | "done";
/** What he has put in its place, in his own words or by picking another quote. */
const madeOf = (mark: Mark | undefined): string | undefined => mark?.pick?.text ?? mark?.text;
const textOf = (line: Line): string => madeOf(marks[line.id]) ?? line.text;
const isEdited = (line: Line): boolean => tidy(line, textOf(line)) !== line.text;
/** It said something else when he edited it, or marked it as done. */
const hasMoved = ({ id, text }: Line): boolean => {
  const mark = marks[id];
  return mark !== undefined && mark.was !== text && madeOf(mark) !== text;
};
const statusOf = (line: Line): Status =>
  marks[line.id]?.status ?? (isEdited(line) ? "edited" : "untouched");

/** Changes what is kept about a line, and forgets it once nothing is. */
function mark(line: Line, change: Partial<Mark>): void {
  const next: Mark = { was: line.text, ...marks[line.id], ...change };
  if (!next.pick) {
    delete next.pick;
  }
  if (next.text === line.text) {
    delete next.text;
    next.was = line.text;
  }
  if (!next.status) {
    delete next.status;
  }
  if (!next.note) {
    delete next.note;
  }
  if (madeOf(next) === undefined && !next.status && !next.note) {
    delete marks[line.id];
  } else {
    marks[line.id] = next;
  }
  saveSoon();
}

/** What the previews are given: every edit that could go into the game. */
const edits = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(marks).flatMap(([id, mark]) => {
      const text = madeOf(mark);
      const { line } = lines.get(id) ?? {};
      return text !== undefined && text.trim() !== "" && line ? [[id, tidy(line, text)]] : [];
    }),
  );
window.desk = { edits };
const screens = new Screens(need("previews"), edits);

// The list.

const [search, kind, era, status] = [
  need<HTMLInputElement>("search"),
  need<HTMLSelectElement>("kind"),
  need<HTMLSelectElement>("era"),
  need<HTMLSelectElement>("status"),
];
const fill = (select: HTMLSelectElement, options: ReadonlyArray<readonly [string, string]>): void =>
  select.append(...options.map(([value, name]) => make("option", { value }, name)));
fill(kind, [["", "Every kind"], ...Object.entries(DESK.kinds)]);
fill(era, [["", "Every era"], ...DESK.eras.map(({ id, name }) => [id, name] as const)]);
fill(status, [
  ["", "Any status"],
  ["untouched", "Untouched"],
  ["edited", "Edited"],
  ["flagged", "Flagged"],
  ["done", "Done"],
  ["noted", "With a note"],
  ["wrong", "Cannot go in yet"],
  ["unseen", "Not in the previews"],
  ["doubted", "Something is in doubt"],
  ["unexplained", "No background yet"],
]);

const order = Object.keys(DESK.kinds);
const entries = DESK.entries.toSorted((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
let shown: ReadonlyArray<Entry> = entries;
let current: Entry | undefined;
let chosen: Line | undefined;

const isWrong = (line: Line): boolean => hasMoved(line) || whyNot(line).length > 0;
/** A quote that he picked goes in whole, so what holds for his own words does not hold for it. */
const whyNot = (line: Line): ReadonlyArray<string> =>
  marks[line.id]?.pick ? [] : wrongWith(line, textOf(line));

/** What each choice under "Any status" leaves in the list. The rest are what a line can be marked as. */
const CHOICES = new Map<string, (line: Line, entry: Entry) => boolean>([
  ["", () => true],
  ["noted", ({ id }) => marks[id]?.note !== undefined],
  ["wrong", isWrong],
  ["unseen", (line) => line.unseen !== undefined],
  ["doubted", (line) => notesOf(line).some(({ doubts }) => doubts.length > 0)],
  ["unexplained", (line, entry) => entry.tellsHistory && line.background.length === 0],
  ["untouched", (line) => statusOf(line) === "untouched" && !line.lock],
]);

function matches(line: Line, words: string, entry: Entry, title = entry.title): boolean {
  const fits =
    CHOICES.get(status.value) ?? ((each: Line): boolean => statusOf(each) === status.value);
  return (
    fits(line, entry) &&
    (words === "" ||
      `${title}\n${line.text}\n${textOf(line)}\n${line.id}\n${marks[line.id]?.note ?? ""}`
        .toLowerCase()
        .includes(words))
  );
}

const list = need("list");
const rows = need("rows");

function filter(): void {
  const words = search.value.trim().toLowerCase();
  shown = entries.filter(
    (entry) =>
      (!kind.value || entry.kind === kind.value) &&
      (!era.value || entry.eras.includes(era.value)) &&
      ((!words && !status.value) || entry.lines.some((line) => matches(line, words, entry))),
  );
  const pieces = shown.reduce((sum, entry) => sum + entry.lines.length, 0);
  need("count").textContent =
    `${shown.length.toLocaleString("en-US")} entries, ${pieces.toLocaleString("en-US")} pieces`;
  rows.style.height = `${shown.length * ROW}px`;
  drawRows();
}

/** Only the rows in sight are there. */
function drawRows(): void {
  const from = Math.max(0, Math.floor(list.scrollTop / ROW) - 4);
  const to = from + Math.ceil(list.clientHeight / ROW) + 8;
  rows.replaceChildren(
    ...shown.slice(from, to).map((entry, i) => {
      const counts = (["edited", "flagged", "done"] as const).flatMap((each) => {
        const n = entry.lines.filter((line) => statusOf(line) === each).length;
        return n > 0 ? [" ", make("em", { class: `is-${each}` }, `${n} ${each}`)] : [];
      });
      const row = make(
        "button",
        { class: "row", "aria-current": String(entry === current), onclick: () => open(entry) },
        make("b", {}, entry.title),
        make("small", {}, `${DESK.kinds[entry.kind] ?? ""} · ${entry.lines.length}`, ...counts),
      );
      row.style.top = `${(from + i) * ROW}px`;
      return row;
    }),
  );
}

function count(): void {
  const mine = [...lines.values()].filter(({ line }) => !line.lock && !line.unseen);
  const done = mine.filter(({ line }) => statusOf(line) === "done").length;
  const edited = [...lines.values()].filter(({ line }) => isEdited(line)).length;
  const progress = need("progress");
  progress.style.setProperty("--far", `${(done / mine.length) * 100}%`);
  progress.querySelector("span")!.textContent =
    `${done.toLocaleString("en-US")} of ${mine.length.toLocaleString("en-US")} done, ${edited} edited`;
}

// The entry.

const sheet = need("entry");
const wordsIn = (text: string): number => text.split(/\s+/).filter(Boolean).length;
const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? "" : "s"}`;

// What is behind it.

const behind = need("background");
/** Text with its links, the names of pieces and what is in bold or in italics. A star inside a word, as in "f**k", is left alone. */
const MARKED =
  /(`[^`]+`|\[[^\]]+\]\([^)]+\)|(?<![\w*])\*\*(?=\S)[^*]+\*\*(?![\w*])|(?<![\w*])\*(?=[^\s*])[^*]+\*(?![\w*])|(?<!\w)_[^_]+_(?!\w))/;
const written = (text: string): ReadonlyArray<Node | string> =>
  text.split(MARKED).map((each) => {
    const [, name, url] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(each) ?? [];
    return name !== undefined && url !== undefined
      ? outside(url, name)
      : /^`.+`$/.test(each)
        ? make("code", {}, each.slice(1, -1))
        : /^\*\*.+\*\*$/.test(each)
          ? make("strong", {}, ...written(each.slice(2, -2)))
          : /^([*_]).+\1$/.test(each)
            ? make("em", {}, each.slice(1, -1))
            : each;
  });
const outside = (url: string, name: string): HTMLElement =>
  make("a", { href: url, target: "_blank", rel: "noreferrer" }, ...written(name));
const paragraph = (text: string): HTMLElement => make("p", {}, ...written(text));

const quoteOf = (line: Line): Quoted | undefined =>
  notesOf(line)
    .flatMap(({ quotes }) => quotes)
    .find(({ piece }) => isQuoteOf(piece, line.id));

/** What was said around it, with the words that the game shows in bold. */
const said = (full: ReadonlyArray<string>, words: string): ReadonlyArray<HTMLElement> =>
  full.length > 0
    ? [
        make(
          "blockquote",
          {},
          ...full.map((each) => {
            const at = each.indexOf(words);
            return at < 0
              ? paragraph(each)
              : make(
                  "p",
                  {},
                  ...written(each.slice(0, at)),
                  make("strong", {}, words),
                  ...written(each.slice(at + words.length)),
                );
          }),
        ),
      ]
    : [];

function alternate(line: Line, { context, full, why, clip, ...swap }: Alternate): HTMLElement {
  const isPicked = marks[line.id]?.pick?.text === swap.text;
  return make(
    "article",
    { class: isPicked ? "other picked" : "other" },
    make("p", { class: "words" }, `“${swap.text}”`),
    make(
      "p",
      { class: "from" },
      [swap.platform, swap.date].filter(Boolean).join(", "),
      " ",
      outside(swap.source, "Source"),
    ),
    make("p", {}, make("b", {}, "Why it fits. "), ...written(why)),
    ...(clip ? [make("p", {}, make("b", {}, "Recording. "), ...written(clip))] : []),
    ...context.map(paragraph),
    ...said(full, swap.text),
    make(
      "button",
      {
        "aria-pressed": String(isPicked),
        onclick: () => {
          mark(line, { pick: isPicked ? undefined : swap });
          if (current) {
            const at = behind.scrollTop;
            open(current, line);
            explain(line, true);
            behind.scrollTop = at;
          }
          screens.type(line, textOf(line));
        },
      },
      isPicked ? "Picked. Go back to the one in the game" : "Use this one",
    ),
  );
}

let explained = "";
/** Beside the lines, what really happened. It keeps its place while he goes through lines about the same. */
function explain(line: Line, again = false): void {
  const mine = notesOf(line);
  const quote = quoteOf(line);
  const now = quote ? line.id : mine.length > 0 ? line.background.join() : "none";
  behind.hidden = !(lines.get(line.id)?.entry.tellsHistory ?? false);
  if (now === explained && !again) {
    return;
  }
  explained = now;
  const size = make("button", {
    onclick: () => {
      behind.classList.toggle("whole");
      name();
    },
  });
  const name = (): void => {
    size.textContent = behind.classList.contains("whole") ? "Show the game" : "Read it large";
  };
  name();
  behind.replaceChildren(
    make("header", {}, make("h2", {}, ...written(mine[0]?.title ?? "No background yet")), size),
    ...(quote
      ? [
          ...quote.context.map(paragraph),
          make("h3", {}, "What he said around it"),
          ...(quote.full.length > 0
            ? said(quote.full, line.text)
            : [paragraph("No fuller version could be found.")]),
          ...(quote.instead.length > 0 ? [make("h3", {}, "What could stand here instead")] : []),
          ...quote.instead.map((each) => alternate(line, each)),
          make("h3", {}, "Where it was said"),
        ]
      : []),
    ...mine.flatMap(({ title, text, doubts, sources }, i) => [
      ...(i > 0 ? [make("h3", {}, ...written(title))] : []),
      ...text.map(paragraph),
      ...doubts.map((each) =>
        make("p", { class: "doubt" }, make("b", {}, "In doubt. "), ...written(each)),
      ),
      make("ul", {}, ...sources.map(({ url, what }) => make("li", {}, outside(url, what)))),
    ]),
  );
  behind.scrollTop = 0;
}

function choose(line: Line): void {
  if (chosen === line) {
    return;
  }
  chosen = line;
  explain(line);
  sheet
    .querySelectorAll(".line")
    .forEach((each) => each.classList.toggle("on", each.id === `line-${line.id}`));
  screens.look(line, textOf(line));
}

/** Makes a box as tall as the words in it. */
const grow = (area: HTMLTextAreaElement): void => {
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight + 2}px`;
};

function lineBox(line: Line): HTMLElement {
  const box = make("article", { class: "line", id: `line-${line.id}` });
  const state = make("span");
  const facts = make("p");
  const wrong = make("div");
  const area = make("textarea", {
    rows: "1",
    spellcheck: "true",
    readonly: line.lock !== undefined,
    "aria-label": line.part,
  });
  area.value = textOf(line);
  const note = make("input", {
    placeholder: "Note: joke does not land, needs context",
    "aria-label": `Note on ${line.part}`,
  });
  note.value = marks[line.id]?.note ?? "";
  const back = make("button", { onclick: () => undo() }, "Undo edit");
  const toggle = (which: "done" | "flagged", name: string, style: string): HTMLButtonElement =>
    make(
      "button",
      {
        class: style,
        onclick: () => {
          const on = marks[line.id]?.status === which;
          mark(line, on ? { status: undefined } : { status: which });
          draw();
        },
      },
      name,
    );
  const [done, flag] = [toggle("done", "Done", "done"), toggle("flagged", "Flag", "flag")];

  const draw = (): void => {
    const text = textOf(line);
    const now = statusOf(line);
    state.textContent = line.lock ? "locked" : now;
    state.className = `is-${now}`;
    done.setAttribute("aria-pressed", String(now === "done"));
    flag.setAttribute("aria-pressed", String(now === "flagged"));
    back.hidden = !isEdited(line);
    const size = `${plural(text.length, "character")}, ${plural(wordsIn(text), "word")}`;
    facts.textContent = isEdited(line)
      ? `${size}. It was ${line.text.length} and ${wordsIn(line.text)}.`
      : size;
    const moved = hasMoved(line)
      ? [
          make(
            "p",
            { class: "wrong" },
            "The game says something else now than when you wrote this, so your edit would be refused.",
          ),
          make("p", {}, `It says: ${line.text}`),
          make(
            "button",
            {
              onclick: () => {
                mark(line, { was: line.text });
                draw();
              },
            },
            "Keep mine over that",
          ),
          " ",
          make("button", { onclick: () => write(line.text) }, "Take what the game says"),
        ]
      : [];
    wrong.replaceChildren(
      ...moved,
      ...whyNot(line).map((why) => make("p", { class: "wrong" }, why)),
      ...(isEdited(line) && !hasMoved(line) ? [make("p", { class: "was" }, line.text)] : []),
      ...(line.earlier === undefined
        ? []
        : [make("p", { class: "earlier" }, `Before the rewrite: ${line.earlier}`)]),
    );
  };
  const write = (text: string): void => {
    if (area.value !== text) {
      area.value = text;
    }
    mark(line, { text });
    draw();
    grow(area);
    screens.type(line, text);
  };
  const undo = (): void => {
    mark(line, { pick: undefined });
    write(line.text);
    explain(line, true);
  };
  area.addEventListener("input", () => write(area.value));
  area.addEventListener("focus", () => choose(line));
  note.addEventListener("focus", () => choose(line));
  note.addEventListener("input", () => mark(line, { note: note.value }));
  box.addEventListener("click", () => choose(line));

  const quotes = line.lock ? [] : quotesIn(line);
  const holes = holesIn(line.text);
  box.append(
    make("header", {}, make("strong", {}, line.part), state),
    area,
    facts,
    ...notesOf(line)
      .flatMap((note) => note.lines.filter(({ piece }) => piece === line.id))
      .map(({ text }) => make("p", { class: "behind" }, "Background: ", ...written(text))),
    ...(quoteOf(line)?.instead.length
      ? [make("p", { class: "behind" }, "Other quotes to pick from are on the right.")]
      : []),
    ...(line.lock ? [make("p", {}, `Locked. ${line.lock}`)] : []),
    ...(line.unseen ? [make("p", {}, `Not in the previews. ${line.unseen}`)] : []),
    ...(quotes.length > 0
      ? [make("p", {}, `A real quote, so keep it word for word: ${quotes.join(" ")}`)]
      : []),
    ...(holes.length > 0
      ? [make("p", {}, `The game fills in ${[...new Set(holes)].join(", ")}.`)]
      : []),
    wrong,
    make("div", { class: "marks" }, done, flag, note, back),
  );
  draw();
  requestAnimationFrame(() => grow(area));
  return box;
}

function open(entry: Entry, line?: Line): void {
  current = entry;
  chosen = undefined;
  history.replaceState(null, "", `#${encodeURIComponent(entry.id)}`);
  const which = entry.id.split("/")[1];
  const related = entry.id.startsWith("code/")
    ? []
    : entries.filter(
        (each) => each !== entry && each.id.split("/")[1] === which && !each.id.startsWith("code/"),
      );
  const eras = DESK.eras.filter(({ id }) => entry.eras.includes(id)).map(({ name }) => name);
  const links = new Map(entry.sources.map((each) => [each.url, each.what]));
  sheet.replaceChildren(
    make("h2", {}, entry.title),
    make("p", {}, [DESK.kinds[entry.kind], ...eras].filter(Boolean).join(" · ")),
    ...(entry.when ? [make("p", {}, entry.when)] : []),
    make(
      "div",
      { class: "links" },
      ...[...links].map(([url, what]) =>
        make(
          "a",
          { href: url, target: "_blank", rel: "noreferrer" },
          `${new URL(url).hostname.replace(/^www\./, "")}${what ? ` (${what})` : ""}`,
        ),
      ),
    ),
    make(
      "div",
      { class: "moves" },
      make("button", { onclick: () => step(-1), title: "Alt and up" }, "Previous"),
      make("button", { onclick: () => step(1), title: "Alt and down" }, "Next"),
      ...related.map((each) =>
        make("button", { onclick: () => open(each) }, `${DESK.kinds[each.kind]}: ${each.title}`),
      ),
      make(
        "button",
        {
          onclick: () => {
            entry.lines
              .filter(({ lock, unseen }) => !lock && !unseen)
              .forEach(
                (each) => (marks[each.id] = { was: each.text, ...marks[each.id], status: "done" }),
              );
            save();
            count();
            open(entry, chosen);
            drawRows();
          },
        },
        "All done",
      ),
    ),
    ...entry.lines.map(lineBox),
  );
  sheet.scrollTop = 0;
  drawRows();
  const words = search.value.trim().toLowerCase();
  const first =
    line ??
    ((words || status.value) && entry.lines.find((each) => matches(each, words, entry, ""))) ??
    undefined;
  const pick =
    first || entry.lines.find(({ lock, places }) => !lock && places.length > 0) || entry.lines[0];
  if (pick) {
    choose(pick);
    if (first) {
      document.getElementById(`line-${pick.id}`)?.scrollIntoView({ block: "nearest" });
    }
  }
}

function step(by: number): void {
  const at = current ? shown.indexOf(current) : -1;
  const next = shown[at + by];
  if (next) {
    const y = (at + by) * ROW;
    if (y < list.scrollTop || y + ROW > list.scrollTop + list.clientHeight) {
      list.scrollTop = y - list.clientHeight / 2;
    }
    open(next);
  }
}
addEventListener("keydown", (event) => {
  if (event.altKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
    event.preventDefault();
    step(event.key === "ArrowDown" ? 1 : -1);
  }
});

// Out and in.

need("export").addEventListener("click", () => {
  const file: Exported = { desk: 1, version: DESK.version, pieces: marks };
  const url = URL.createObjectURL(
    new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: "application/json" }),
  );
  const link = make("a", {
    href: url,
    download: `tmm2-copy-${new Date().toISOString().slice(0, 10)}.json`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const wrong = [...lines.values()].filter(({ line }) => isEdited(line) && isWrong(line)).length;
  saved.textContent = `Exported ${plural(Object.keys(marks).length, "piece")}${wrong > 0 ? `. ${wrong} of them cannot go in yet` : ""}`;
  saved.className = wrong > 0 ? "bad" : "";
});
const file = need<HTMLInputElement>("file");
need("import").addEventListener("click", () => file.click());
async function bringIn(): Promise<void> {
  const [picked] = file.files ?? [];
  if (!picked) {
    return;
  }
  try {
    const found = parse(EXPORTED, JSON.parse(await picked.text()));
    const clash = Object.keys(found.pieces).filter(
      (id) => marks[id] && JSON.stringify(marks[id]) !== JSON.stringify(found.pieces[id]),
    );
    if (
      clash.length === 0 ||
      confirm(
        `${plural(clash.length, "piece")} here would be replaced by what is in the file. Go on?`,
      )
    ) {
      marks = { ...marks, ...found.pieces };
      save();
      saved.textContent = `Imported ${plural(Object.keys(found.pieces).length, "piece")}`;
      count();
      filter();
      if (current) {
        open(current);
      }
    }
  } catch {
    saved.textContent = "That is not a file from the copy desk";
    saved.className = "bad";
  }
  file.value = "";
}
file.addEventListener("change", () => void bringIn());

let typing = 0;
search.addEventListener("input", () => {
  clearTimeout(typing);
  typing = window.setTimeout(() => {
    list.scrollTop = 0;
    filter();
  }, 120);
});
[kind, era, status].forEach((each) =>
  each.addEventListener("change", () => {
    list.scrollTop = 0;
    filter();
  }),
);
list.addEventListener("scroll", drawRows, { passive: true });
addEventListener("resize", () => {
  drawRows();
  sheet.querySelectorAll("textarea").forEach(grow);
});

count();
filter();
const asked = decodeURIComponent(location.hash.slice(1));
const first = entries.find(({ id }) => id === asked) ?? entries[0];
if (first) {
  open(first);
}
