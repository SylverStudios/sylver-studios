import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite-plus";
import type { Page } from "playwright-core";
import { launch, serve } from "../pictures/browser.ts";
import { Mistake } from "../command.ts";
import { GAME, readCatalog } from "./catalog.ts";
import { changed } from "./changed.ts";
import { isKnown, PHONE, placesOf, unseen } from "./places.ts";
import type { Piece } from "./reader.ts";
import { MOMENTS, ON_A_PHONE } from "./survey.ts";

export const OUT = join(GAME, "tools/out/copy");
const FOUND = join(GAME, "tools/copy/found.json");
/** In how many places it tries whether a piece is really there. */
const MOST = 60;
/** How many moments one page of the browser is used for. */
const PAGE = 100;

export async function make(
  outDir = OUT,
  publicDir: string | false = join(GAME, "public"),
): Promise<void> {
  await build({
    configFile: join(GAME, "tools/copy/vite.config.ts"),
    logLevel: "error",
    publicDir,
    build: { outDir, emptyOutDir: false },
  });
}

/** A preview of the built desk, on a page of its own. */
export async function open<T>(
  size: { width: number; height: number },
  act: (page: Page) => Promise<T>,
): Promise<T> {
  const { url, close } = await serve(OUT);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: size });
    page.setDefaultTimeout(120_000);
    page.on("pageerror", ({ message }) => process.stderr.write(`${message}\n`));
    await page.goto(`${url}copy-stage.html`);
    await page.waitForFunction(() => window.stage !== undefined);
    return await act(page);
  } finally {
    await browser.close();
    close();
  }
}

/** A moment that never comes must not hold up the rest. */
const inTime = <T>(work: Promise<T>, shot: string): Promise<T> =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`${shot} never came.`)), 60_000).unref();
    }),
  ]);

/** Does something at each of these, a page of the browser for every so many. A page that breaks is not the fault of the moment, so that gets one more try. */
async function each<T>(
  all: ReadonlyArray<T>,
  size: { width: number; height: number },
  act: (page: Page, one: T) => Promise<void>,
  name: (one: T) => string,
): Promise<ReadonlyArray<string>> {
  const failed: Array<string> = [];
  const tries = new Map<T, number>();
  const queue = [...all];
  let crashes = 0;
  while (queue.length > 0) {
    const work = open(size, async (page) => {
      for (let i = 0; i < PAGE && queue[0] !== undefined; i++) {
        const [one] = queue;
        try {
          await inTime(act(page, one), name(one));
        } catch (error) {
          const [why = ""] = (error instanceof Error ? error.message : String(error)).split("\n");
          const tried = (tries.get(one) ?? 0) + 1;
          tries.set(one, tried);
          if (tried === 1) {
            return;
          }
          failed.push(`${name(one)}: ${why}`);
        }
        queue.shift();
      }
    });
    // The browser itself may break before the game is there.
    await work.catch((error: unknown) => {
      crashes += 1;
      if (crashes > 3) {
        throw error;
      }
    });
  }
  return failed;
}

/** Plays the game to each of these moments, and says what comes up there of what the code says. */
export const survey = (
  shots: ReadonlyArray<string>,
  size: { width: number; height: number },
  came: (shot: string, ids: ReadonlyArray<string>) => void,
): Promise<ReadonlyArray<string>> =>
  each(
    shots,
    size,
    async (page, shot) => came(shot, await page.evaluate((it) => window.stage!.survey(it), shot)),
    (shot) => shot,
  );

/** The first of these places where a piece is seen to change when somebody edits it. Two pieces may say the same, and only one of them is there. */
async function proven(
  pieces: ReadonlyArray<Piece>,
  places: ReadonlyMap<string, ReadonlyArray<string>>,
  size: { width: number; height: number },
): Promise<{ found: ReadonlyMap<string, string>; failed: ReadonlyArray<string> }> {
  const found = new Map<string, string>();
  const failed = await each(
    pieces.filter(({ id }) => places.has(id)),
    size,
    async (page, { id, text }) => {
      const where = await page.evaluate(
        async ([name, now, shots]) => {
          // What is said once would only change if the page loaded again.
          if (window.copy.atLoad.has(name)) {
            return shots[0];
          }
          for (const shot of shots) {
            const { places: there } = await window.stage!.show(
              { shot, id: name, text: now },
              { [name]: now },
            );
            if (there.length > 0) {
              return shot;
            }
          }
          return undefined;
        },
        [id, changed(text), places.get(id) ?? []] as const,
      );
      if (where !== undefined) {
        found.set(id, where);
      }
    },
    ({ id }) => id,
  );
  return { found, failed };
}

/** Plays the game to every moment in the list, and writes down where each thing that the code says comes up. Gives back what never does. */
export async function find(): Promise<ReadonlyArray<string>> {
  await make();
  const code = readCatalog().pieces.filter(
    ({ id, lock }) => id.startsWith("code/") && !lock && unseen(id) === undefined,
  );
  const all: Record<string, ReadonlyArray<string>> = {};
  const failed: Array<string> = [];
  for (const { shots, size, suffix } of [
    { shots: MOMENTS, size: { width: 1280, height: 720 }, suffix: "" },
    // Some of it is somewhere else on a phone, and some is only there.
    {
      shots: [...ON_A_PHONE, ...MOMENTS.filter((shot) => !ON_A_PHONE.includes(shot))],
      size: { width: 390, height: 664 },
      suffix: PHONE,
    },
  ]) {
    const seen = new Map<string, Array<string>>();
    failed.push(
      ...(await survey(shots, size, (shot, ids) => {
        for (const id of ids) {
          seen.set(id, [...(seen.get(id) ?? []), shot]);
        }
      })),
    );
    const left = code.filter(({ id }) => {
      const [first] = all[id] ?? [];
      return !isKnown(id) && (first === undefined || !seen.get(id)?.includes(first));
    });
    const some = new Map([...seen].map(([id, places]) => [id, places.slice(0, MOST)]));
    const { found, failed: broken } = await proven(left, some, size);
    failed.push(...broken);
    found.forEach((shot, id) => (all[id] = [...(all[id] ?? []), shot + suffix]));
  }
  if (failed.length > 0) {
    throw new Mistake(
      `The game could not be brought to these, so nothing was written: ${failed.join("; ")}`,
    );
  }
  const sorted = Object.fromEntries(code.flatMap(({ id }) => (all[id] ? [[id, all[id]]] : [])));
  writeFileSync(FOUND, `${JSON.stringify(sorted, null, 2)}\n`);
  return code.filter(({ id }) => !all[id] && !isKnown(id)).map(({ id }) => id);
}

/** The sizes that the desk shows every piece in. */
const SIZES = [
  { width: 1280, height: 720 },
  { width: 390, height: 664 },
  { width: 320, height: 568 },
];
/** How many pages of the browser go through them at once. */
const AT_ONCE = 2;

/** What is wrong with the previews of one size. */
export interface Checked {
  name: string;
  previews: number;
  /** Those with something in front of the words. */
  covered: ReadonlyArray<string>;
  /** How many have the same words somewhere else too, in something that is not about the piece. */
  strays: number;
  /** Pieces that he can edit, and that did not come up in the first place that the desk shows them in. */
  lost: ReadonlyArray<string>;
  failed: ReadonlyArray<string>;
}

/** Looks at every piece in every place that the desk has for it, at one size. */
async function checkAt(
  size: { width: number; height: number },
  wanted: (id: string) => boolean,
): Promise<Checked> {
  const isTall = size.width < size.height;
  const shots = new Map<string, Array<{ id: string; text: string; counts: boolean }>>();
  let previews = 0;
  for (const { id, text, lock } of readCatalog().pieces.filter((each) => wanted(each.id))) {
    const all = placesOf(id)
      .map(({ shot }) => shot)
      .filter((shot) => isTall || !shot.endsWith(PHONE));
    const first = (isTall && all.find((shot) => shot.endsWith(PHONE))) || all[0];
    for (const each of new Set(all)) {
      const shot = each.replace(PHONE, "");
      previews += 1;
      shots.set(shot, [...(shots.get(shot) ?? []), { id, text, counts: !lock && each === first }]);
    }
  }
  const covered: Array<string> = [];
  const lost: Array<string> = [];
  let strays = 0;
  const queue = [...shots];
  const look = async (page: Page, [shot, mine]: (typeof queue)[number]): Promise<void> => {
    const { found: wrong, others } = await page.evaluate(
      async ([where, all]) => {
        const stage = window.stage!;
        const found: Array<{ id: string; under: ReadonlyArray<string> }> = [];
        let others = 0;
        for (const [i, { counts, ...one }] of all.entries()) {
          const asked = { shot: where, ...one };
          const still = i > 0 ? await stage.still(asked) : null;
          const {
            places,
            under,
            strays: more,
          } = still && still.places.length > 0 && !still.unsure
            ? still
            : await stage.show(asked, {});
          others += more > 0 ? 1 : 0;
          if (under.length > 0 || (counts && places.length === 0)) {
            found.push({ id: one.id, under });
          }
        }
        return { found, others };
      },
      [shot, mine] as const,
    );
    strays += others;
    for (const { id, under } of wrong) {
      if (under.length > 0) {
        covered.push(`${id} at ${shot}, behind ${under.join(" and ")}`);
      } else {
        lost.push(id);
      }
    }
  };
  const failed = await Promise.all(
    Array.from({ length: AT_ONCE }, (_, i) =>
      each(
        queue.filter((__, at) => at % AT_ONCE === i),
        size,
        look,
        ([shot]) => shot,
      ),
    ),
  );
  return {
    name: `${size.width}x${size.height}`,
    previews,
    covered,
    strays,
    lost,
    failed: failed.flat(),
  };
}

/** Looks at every preview that the desk can show, and says where the words are not in full view. */
export async function check(
  wanted: (id: string) => boolean = () => true,
  told: (each: Checked) => void = () => {},
): Promise<ReadonlyArray<Checked>> {
  await make();
  const all: Array<Checked> = [];
  for (const size of SIZES) {
    const one = await checkAt(size, wanted);
    told(one);
    all.push(one);
  }
  return all;
}
