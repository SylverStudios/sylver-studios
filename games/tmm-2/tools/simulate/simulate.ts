import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { Mistake, reason } from "../command.ts";
import { bundle } from "./bundle.ts";
import { UNFIT } from "./changes.ts";
import type { Changes } from "./changes.ts";
import type { Game, Job } from "./game.ts";
import type { PlayerId } from "./roster.ts";

export interface Plan {
  players: ReadonlyArray<PlayerId>;
  seeds: ReadonlyArray<number>;
  changes?: Changes;
  /** How many games at a time. As many as there are processors, unless given. */
  jobs?: number;
  remembers?: boolean;
  /** Hears of every game as it ends. */
  played?: (game: Game, done: number, all: number) => void;
}

/** Whoever takes longest over a game goes first, so that no processor is left with one at the end. */
const SLOW = new Set<PlayerId>(["hopeless", "ponders", "careless"]);

/** Plays every seed for every player, and gives the games back in that order, however they were shared out. */
export async function simulate(plan: Plan): Promise<ReadonlyArray<Game>> {
  const { players, seeds, changes = {}, remembers = true, played } = plan;
  const wanted = players.flatMap((player) => seeds.map((seed): Job => ({ player, seed })));
  const waiting = wanted.toSorted(
    (a, b) => Number(SLOW.has(b.player)) - Number(SLOW.has(a.player)),
  );
  checkFiles(changes);
  const folder = await mkdtemp(join(tmpdir(), "tmm2-"));
  const games: Array<Game> = [];
  try {
    const file = await bundle(fileURLToPath(new URL("game.ts", import.meta.url)), folder, {
      changes,
      remembers,
    });
    const size = Math.min(plan.jobs ?? availableParallelism(), wanted.length);
    const pool = Array.from({ length: size }, () => new Worker(file));
    try {
      await Promise.all(
        pool.map(
          (worker) =>
            new Promise<void>((resolve, reject) => {
              const next = (): void => {
                const job = waiting.shift();
                if (job) {
                  worker.postMessage(job);
                } else {
                  resolve();
                }
              };
              worker.on("error", (error) => {
                const why = reason(error);
                reject(why.startsWith(UNFIT) ? new Mistake(why) : error);
              });
              worker.on("message", (game: Game) => {
                games.push(game);
                played?.(game, games.length, wanted.length);
                next();
              });
              next();
            }),
        ),
      );
    } finally {
      await Promise.all(pool.map((worker) => worker.terminate()));
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
  return wanted.map(({ player, seed }) =>
    games.find((game) => game.player === player && game.seed === seed)!,
  );
}

function checkFiles(changes: Changes): void {
  for (const file of Object.keys(changes)) {
    if (!existsSync(fileURLToPath(new URL(`../../src/${file}`, import.meta.url)))) {
      throw new Mistake(`There is no src/${file}. Name a file by its path under src.`);
    }
  }
}

export type { Changes, Game };
