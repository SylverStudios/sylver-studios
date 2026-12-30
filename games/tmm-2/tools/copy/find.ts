import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite-plus";
import type { Page } from "playwright-core";
import { launch, serve } from "../pictures/browser.ts";
import { Mistake } from "../command.ts";
import { GAME, readCatalog } from "./catalog.ts";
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

/** The same words with one letter changed, so that they need as much room as before. The game leaves words out where they are too long. */
const changed = (text: string): string => {
  const now = text.replace(/(^|\})([^{}]*?)[A-Za-z]/, "$1$2Z");
  return now === text ? `Z${text}` : now;
};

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

/** Goes through every piece that he can edit, in the first place that the desk shows it in, and gives back those that are not there. */
export async function check(
  size: { width: number; height: number },
  wanted: (id: string) => boolean = () => true,
): Promise<ReadonlyArray<string>> {
  await make();
  const shots = new Map<string, Array<{ id: string; text: string }>>();
  for (const { id, text, lock } of readCatalog().pieces) {
    const all = placesOf(id).map(({ shot }) => shot);
    const onPhone = size.width < size.height ? all.find((shot) => shot.endsWith(PHONE)) : undefined;
    const shot = (onPhone ?? all.find((each) => !each.endsWith(PHONE)))?.replace(PHONE, "");
    if (shot && !lock && wanted(id)) {
      shots.set(shot, [...(shots.get(shot) ?? []), { id, text }]);
    }
  }
  const lost: Array<string> = [];
  const failed = await each(
    [...shots],
    size,
    async (page, [shot, mine]) => {
      lost.push(
        ...(await page.evaluate(
          async ([where, all]) => {
            const stage = window.stage!;
            const gone: Array<string> = [];
            for (const [i, one] of all.entries()) {
              const asked = { shot: where, ...one };
              if (i > 0 && (await stage.still(asked)).places.length > 0) {
                continue;
              }
              if ((await stage.show(asked, {})).places.length === 0) {
                gone.push(one.id);
              }
            }
            return gone;
          },
          [shot, mine] as const,
        )),
      );
    },
    ([shot]) => shot,
  );
  return [...lost, ...failed];
}
