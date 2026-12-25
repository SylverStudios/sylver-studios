import type { Lines } from "../audio/voice.ts";

/** Files a mechanic brings. Every key starts with "<mechanic>/", which is also its folder. */
export interface MechanicAssets {
  /** `public/art/<key>.png` */
  images?: ReadonlyArray<`${string}/${string}`>;
  /** `public/art/<key>.png`, cut into frames of this size. */
  sheets?: Readonly<Record<`${string}/${string}`, { frameWidth: number; frameHeight: number }>>;
  /** `public/audio/<key>.mp3` */
  sounds?: ReadonlyArray<`${string}/${string}`>;
  /** More for him to say. The clips are in `public/audio/voice`, with a `sources-<mechanic>.json`. */
  voice?: Readonly<Record<`${string}/${string}`, Lines>>;
}

const modules = import.meta.glob<{ default: MechanicAssets }>("./*/assets.ts", { eager: true });

/** What every mechanic brings, in the game or not. */
export const MECHANIC_ASSETS: ReadonlyArray<MechanicAssets> = Object.values(modules).map(
  (module) => module.default,
);

let loaded: ReadonlyArray<MechanicAssets> = MECHANIC_ASSETS;

/** Loads these and no others, for a game that does not use them all. Call it before anything else. */
export function loadOnly(...chosen: ReadonlyArray<MechanicAssets>): void {
  loaded = chosen;
}

/** What the game being played needs. */
export const loadedAssets = (): ReadonlyArray<MechanicAssets> => loaded;
