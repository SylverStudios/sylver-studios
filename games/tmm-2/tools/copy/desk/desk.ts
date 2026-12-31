import { parse } from "valibot";
import { DESK } from "./given-entries.ts";
import type { Entry, Line } from "../entries.ts";
import { EXPORTED, holesIn, MARKS, quotesIn, tidy, wrongWith } from "../rules.ts";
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

type Status = "untouched" | "edited" | "flagged" | "done";
const textOf = (line: Line): string => marks[line.id]?.text ?? line.text;
const isEdited = (line: Line): boolean => tidy(line, textOf(line)) !== line.text;
/** It said something else when he edited it, or marked it as done. */
const hasMoved = ({ id, text }: Line): boolean => {
  const mark = marks[id];
  return mark !== undefined && mark.was !== text && mark.text !== text;
};
const statusOf = (line: Line): Status =>
  marks[line.id]?.status ?? (isEdited(line) ? "edited" : "untouched");

/** Changes what is kept about a line, and forgets it once nothing is. */
function mark(line: Line, change: Partial<Mark>): void {
  const next: Mark = { was: line.text, ...marks[line.id], ...change };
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
  if (next.text === undefined && !next.status && !next.note) {
    delete marks[line.id];
  } else {
    marks[line.id] = next;
  }
  saveSoon();
}

/** What the previews are given: every edit that could go into the game. */
const edits = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(marks).flatMap(([id, { text }]) => {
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
]);

const order = Object.keys(DESK.kinds);
const entries = DESK.entries.toSorted((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
let shown: ReadonlyArray<Entry> = entries;
let current: Entry | undefined;
let chosen: Line | undefined;

const isWrong = (line: Line): boolean => hasMoved(line) || wrongWith(line, textOf(line)).length > 0;

function matches(line: Line, words: string, title: string): boolean {
  const wanted = status.value;
  const fits =
    wanted === "" ||
    (wanted === "noted"
      ? marks[line.id]?.note !== undefined
      : wanted === "wrong"
        ? isWrong(line)
        : wanted === "unseen"
          ? line.unseen !== undefined
          : statusOf(line) === wanted && (wanted !== "untouched" || !line.lock));
  return (
    fits &&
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
      ((!words && !status.value) || entry.lines.some((line) => matches(line, words, entry.title))),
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

function choose(line: Line): void {
  if (chosen === line) {
    return;
  }
  chosen = line;
  sheet
    .querySelectorAll(".line")
    .forEach((each) => each.classList.toggle("on", each.id === `line-${line.id}`));
  screens.look(line, textOf(line));
}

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
  const back = make("button", { onclick: () => write(line.text) }, "Undo edit");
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

  const grow = (): void => {
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight + 2}px`;
  };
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
      ...wrongWith(line, text).map((why) => make("p", { class: "wrong" }, why)),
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
    grow();
    screens.type(line, text);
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
  requestAnimationFrame(grow);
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
    ((words || status.value) && entry.lines.find((each) => matches(each, words, ""))) ??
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
addEventListener("resize", drawRows);

count();
filter();
const asked = decodeURIComponent(location.hash.slice(1));
const first = entries.find(({ id }) => id === asked) ?? entries[0];
if (first) {
  open(first);
}
