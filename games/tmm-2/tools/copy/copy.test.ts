import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { apply } from "./apply.ts";
import { isAbout, readNotes } from "./background.ts";
import { GAME, readCatalog } from "./catalog.ts";
import { placesOf, unseen } from "./places.ts";
import { isQuoteOf } from "./rules.ts";

const { pieces, unknown } = readCatalog();
const textOf = (id: string): string => pieces.find((each) => each.id === id)?.text ?? "";

describe("the copy desk", () => {
  it("knows every string in the data", () => {
    // Is it copy? Say so in tools/copy/fields.ts.
    expect(unknown).toEqual([]);
  });

  it("can show everything there is to read, or says why nobody sees it", () => {
    const lost = pieces.filter(
      ({ id, lock }) =>
        placesOf(id).length === 0 && unseen(id) === undefined && !(lock && id.startsWith("code/")),
    );
    // `pnpm copy find` looks for them in the game. One that it cannot find needs a moment in tools/copy/survey.ts.
    expect(lost.map(({ id }) => id)).toEqual([]);
  });

  it("gives everything a name of its own", () => {
    expect(new Set(pieces.map(({ id }) => id)).size).toBe(pieces.length);
  });
});

describe("the background notes", () => {
  const notes = readNotes();

  it("are about pieces that are there", () => {
    const named = notes.flatMap(({ id, pieces: about, lines, quotes }) =>
      [...about, ...lines.map(({ piece }) => piece), ...quotes.map(({ piece }) => piece)].map(
        (name) => ({ id, name }),
      ),
    );
    expect(named.filter(({ name }) => !pieces.some(({ id }) => isAbout(name, id)))).toEqual([]);
  });

  it("give every quote its words in full, and something else that he said", () => {
    const quotes = notes.flatMap(({ quotes: each }) => each);
    const bare = quotes.filter(
      ({ context, full, instead }) =>
        [context, full, instead].some((each) => each.length === 0) ||
        instead.some((each) => each.context.length === 0 || each.full.length === 0),
    );
    expect(bare.map(({ piece }) => piece)).toEqual([]);
    const lost = quotes.filter(
      ({ piece }) => !pieces.some(({ id, lock }) => lock && isQuoteOf(piece, id)),
    );
    expect(lost.map(({ piece }) => piece)).toEqual([]);
  });
});

describe("what comes back from the desk", () => {
  let folder = "";
  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "copy-"));
    for (const each of ["src", "index.html", "public/content", "public/audio/voice"]) {
      cpSync(join(GAME, each), join(folder, each), {
        recursive: true,
        filter: (path) => !path.endsWith(".mp3"),
      });
    }
  });
  afterAll(() => rmSync(folder, { recursive: true }));

  it("is written into data, code and the page, and nothing else changes", () => {
    const edits = {
      "things/commodore/text": 'It said "no" twice.\nThen \\ yes.',
      "cronies/roy-cohn/fired": 'HE\'S "OUT".',
      "code/content/tips/TIPS/hire/body#3": "Wait {away}, `then` $5 \\ {They}.",
      "page/loading": "Counting < money",
    };
    const files = ["src/content/tips.ts", "src/mechanics/works/things.json"];
    const before = files.map((file) => readFileSync(join(folder, file), "utf8").split("\n"));
    const marks = Object.fromEntries(
      Object.entries(edits).map(([id, text]) => [id, { was: textOf(id), text }]),
    );
    const { changed, refused } = apply({ desk: 1, version: "", pieces: marks }, { folder });
    expect(refused).toEqual([]);
    expect(changed).toEqual(Object.keys(edits));
    files.forEach((file, i) => {
      const now = readFileSync(join(folder, file), "utf8").split("\n");
      expect(now.filter((line, at) => line !== before[i]?.[at])).toHaveLength(1);
    });
  });

  it("is refused by name where it has changed since, is locked, or has a real quote changed", () => {
    const quoted = pieces.find(
      ({ id, lock, text }) => id.startsWith("things/") && !lock && /"[^"]+"/.test(text),
    )!;
    const date = pieces.find(({ id }) => id === "things/commodore/year")!;
    const { changed, refused } = apply(
      {
        desk: 1,
        version: "",
        pieces: {
          "things/commodore/name": { was: "Something else", text: "Mine" },
          [date.id]: { was: date.text, text: "1999" },
          [quoted.id]: { was: quoted.text, text: "No quote at all." },
          "things/nothing/text": { was: "a", text: "b" },
        },
      },
      { folder },
    );
    expect(changed).toEqual([]);
    expect(refused.map(({ id }) => id)).toEqual([
      "things/commodore/name",
      date.id,
      quoted.id,
      "things/nothing/text",
    ]);
  });

  it("puts another quote in with its day, credit and source, but never over a recording or a post", () => {
    const pick = {
      text: "Something else he said.",
      date: "1990-03-01",
      platform: "Playboy",
      source: "https://example.com/playboy",
    };
    const ids = [
      "ticker/q-19801006-to-me-ambition-is-a-bad",
      "cronies/fred-trump/quote/text",
      "code/content/story/TRANSITIONS/exile/post/quote",
    ];
    const taken = pieces.filter(({ id }) =>
      ids.some((each) => id === each || id === `${each}/text`),
    );
    const fixed = ["voice/", "posts/"].map((kind) => pieces.find(({ id }) => id.startsWith(kind))!);
    const { changed, refused } = apply(
      {
        desk: 1,
        version: "",
        pieces: Object.fromEntries(
          [...taken, ...fixed].map(({ id, text }) => [id, { was: text, pick }]),
        ),
      },
      { folder },
    );
    expect(changed).toHaveLength(ids.length);
    expect(refused.map(({ id }) => id)).toEqual(fixed.map(({ id }) => id));
    const read = (file: string): string => readFileSync(join(folder, file), "utf8");
    const bank: unknown = JSON.parse(read("public/content/news-bank.json"));
    expect(bank).toContainEqual(
      expect.objectContaining({
        text: pick.text,
        date: pick.date,
        platform: "Playboy",
        source_url: pick.source,
      }),
    );
    expect(read("src/economy/roster/trust-fund-kid.ts")).toContain('date: "1990-03-01"');
    expect(read("src/content/story.ts")).toContain('where: "Playboy, March 1, 1990"');
  });
});
