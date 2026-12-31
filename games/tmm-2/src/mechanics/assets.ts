import type { Lines } from "../audio/voice.ts";
import achievements from "./achievements/assets.ts";
import cronies from "./cronies/assets.ts";
import posting from "./posting/assets.ts";
import reading from "./reading/assets.ts";
import secondTerm from "./second-term/assets.ts";
import visitors from "./visitors/assets.ts";
import works from "./works/assets.ts";

/** Files a mechanic brings. Every key starts with "<mechanic>/", which is also its folder. */
export interface MechanicAssets {
  /** `public/art/<key>.png` */
  images?: ReadonlyArray<`${string}/${string}`>;
  /** `public/art/<key>.png`, cut into frames of this size. */
  sheets?: Readonly<Record<`${string}/${string}`, { frameWidth: number; frameHeight: number }>>;
  /** `public/audio/<key>.mp3` */
  sounds?: ReadonlyArray<`${string}/${string}`>;
  /** More for him to say. The clips are in `public/audio/voice`, and the sources files there say where each is from. */
  voice?: Readonly<Record<`${string}/${string}`, Lines>>;
}

/** What every mechanic brings. */
export const MECHANIC_ASSETS: ReadonlyArray<MechanicAssets> = [
  cronies,
  visitors,
  posting,
  achievements,
  reading,
  secondTerm,
  works,
];
