import type { Browser, BrowserContext } from "playwright-core";
import { reason } from "../command.ts";
import { launch, serve } from "./browser.ts";
import { Game, room, stopwatch } from "./game.ts";
import { SCENES } from "./scenes.ts";
import type { Scene, SceneId } from "./scenes.ts";
import type { Size } from "./sizes.ts";

export interface Shot {
  /** The folder of the build it is of. */
  dist: string;
  scene: SceneId;
  size: Size;
}
export type Taken = Shot &
  ({ picture: Buffer; problem?: never } | { picture?: never; problem: string });

/** One picture takes about six seconds. After this many something hangs. */
const LIMIT = 90;

async function take(
  context: BrowserContext,
  url: string,
  { scene, size }: Shot,
  looks: boolean,
): Promise<Buffer> {
  const { save, says, steps, shows, about }: Scene = SCENES[scene];
  const game = await Game.open(context, { url, size, save, says });
  const { era } = (await game.seen()).state;
  const wanted = save?.era ?? "trust-fund-kid";
  if (era !== wanted) {
    throw new Error(`It opened in ${era} and not in ${wanted}.`);
  }
  if (steps) {
    await steps(game);
  } else {
    await game.press("Enter");
    await game.play(2);
  }
  const seen = await game.seen();
  if (game.errors.length > 0) {
    throw new Error(`The game threw: ${game.errors.join("; ")}`);
  }
  if (!shows(seen)) {
    const { card, story, moments, strip, room: row, arrived } = seen;
    const up = { era: seen.state.era, card, story, moments, strip, arrived, room: row };
    throw new Error(`It does not show this: ${about}. What is up is ${JSON.stringify(up)}`);
  }
  const picture = looks ? await game.picture() : Buffer.alloc(0);
  await game.close();
  return picture;
}

const zoneOf = (id: SceneId): string | undefined => {
  const scene: Scene = SCENES[id];
  return scene.zone;
};

/** Stops waiting after so many seconds. */
async function within<T>(seconds: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`It took more than ${seconds} seconds.`)),
      seconds * 1000,
    );
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Takes every shot in one browser, a few at a time, each in a page of its own with a time limit and a second
 * try. One that fails says why and holds up nothing. `looks` false only checks that every scene comes up.
 */
export async function shoot(
  shots: ReadonlyArray<Shot>,
  {
    jobs = 1,
    looks = true,
    done = () => {},
  }: { jobs?: number; looks?: boolean; done?: (shot: Taken, count: number) => void } = {},
): Promise<ReadonlyArray<Taken>> {
  const script = await stopwatch();
  const dists = [...new Set(shots.map(({ dist }) => dist))];
  const servers = new Map(
    await Promise.all(dists.map(async (dist) => [dist, await serve(dist)] as const)),
  );
  let browser: Browser = await launch();
  const taken = new Map<Shot, Taken>();
  const waiting = [...shots];
  const attempt = async (shot: Shot): Promise<Taken> => {
    const work = async (): Promise<Taken> => {
      if (!browser.isConnected()) {
        browser = await launch();
      }
      const context = await room(browser, shot.size, script, zoneOf(shot.scene));
      try {
        const url = servers.get(shot.dist)?.url ?? "";
        return { ...shot, picture: await within(LIMIT, take(context, url, shot, looks)) };
      } finally {
        void context.close().catch(() => {});
      }
    };
    return work()
      .catch(work)
      .catch((error: unknown) => ({ ...shot, problem: reason(error) }));
  };
  const work = async (): Promise<void> => {
    for (let shot = waiting.shift(); shot; shot = waiting.shift()) {
      const result = await attempt(shot);
      taken.set(shot, result);
      done(result, taken.size);
    }
  };
  try {
    await Promise.all(Array.from({ length: jobs }, work));
  } finally {
    await browser.close();
    servers.forEach(({ close }) => close());
  }
  return shots.flatMap((shot) => taken.get(shot) ?? []);
}
