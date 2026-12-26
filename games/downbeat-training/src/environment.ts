/**
 * Where the Groove is played. Everything about a place is in one of these: the scene, the thing that is
 * hit and how it takes it, the music and its tempos, and anything that happens on set beats. The
 * engine, the lane, the rewards and the stage read it and know nothing else about the place.
 */
import type { Song } from "./groove/band.ts";
import type { Layout } from "./layout.ts";

export interface Scene {
  /** How much larger than its pixels everything is drawn. */
  zoom: number;
  /** Where feet go. */
  ground: number;
  /** Nothing to be read goes above this: the buttons are there. */
  top: number;
  /** The fighter's and the target's places across. */
  hero: number;
  spot: number;
  width: number;
}

export interface Target {
  /** Its picture, feet at the bottom middle. */
  picture: () => HTMLCanvasElement;
  /** How high above its feet a hit lands. */
  middle: number;
  /** The colours of what flies off it. */
  bits: [string, string];
  /** How far it leans when hit: 1 is a straw sack, 0 does not budge. */
  give: number;
  /** Where it goes on each beat, round and round, from where it stands. Left out, it stays put. */
  path?: Array<[number, number]>;
  /** How high it hops on the way. */
  hop?: number;
}

export interface BeatEvent {
  /** Every this many beats, starting on beat `on`. */
  every: number;
  on: number;
  /** Drawn for the beat that follows, `p` running 0 to 1. */
  draw: (ctx: CanvasRenderingContext2D, p: number, scene: Scene) => void;
}

export interface Lights {
  /** The room before any layer is in. */
  dark: string;
  /** The floor, with the bass. */
  floor: string;
  /** The shafts from above, with the chords: one colour a bar, round and round. */
  beams: Array<string>;
  /** What floats up with the melody. */
  motes: string;
}

export interface Environment {
  id: string;
  song: Song;
  /** The three the menu offers. The tutorial takes the first. */
  tempos: [number, number, number];
  backdrop: (ctx: CanvasRenderingContext2D, layout: Layout, scene: Scene) => void;
  target: Target;
  events?: Array<BeatEvent>;
  lights: Lights;
}
