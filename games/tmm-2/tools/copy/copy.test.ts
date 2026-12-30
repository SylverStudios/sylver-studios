import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { apply } from "./apply.ts";
import { GAME, readCatalog } from "./catalog.ts";
import { placesOf, unseen } from "./places.ts";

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
});
