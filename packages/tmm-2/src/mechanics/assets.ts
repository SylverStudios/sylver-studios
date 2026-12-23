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

export const MECHANIC_ASSETS: ReadonlyArray<MechanicAssets> = Object.values(modules).map(
  (module) => module.default,
);
