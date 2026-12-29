import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import { ERAS, reached } from "../economy/eras.ts";
import { MECHANIC_ASSETS } from "../mechanics/assets.ts";
import { ALL_LINES, poolOf } from "./voice.ts";

/** Few enough at a time to leave room for the music. */
const LANES = 3;

const keyOf = (clip: string): string => `voice-${clip}`;
const fileOf = (clip: string): string => `audio/voice/${clip}.mp3`;

/** Whether anything in this game can make him say it: a moment of the game itself, or of something it loads. */
const comesUp = (moment: string): boolean =>
  !moment.includes("/") || MECHANIC_ASSETS.some(({ voice = {} }) => moment in voice);

/**
 * His recordings, kept as the small files they arrive as. Decoded, they would take ten times the
 * memory, so each is decoded as he says it and dropped afterward.
 */
export class Recordings {
  private readonly files = new Map<string, ArrayBuffer>();
  private readonly asked = new Set<string>();
  private readonly flying = new Map<string, Promise<void>>();
  /** Decoded ahead of time, or about to be. */
  private readonly warm = new Map<string, Promise<AudioBuffer | null>>();
  private queue: Array<string> = [];
  private lanes = 0;

  /** Fetches what an era can need, in the background, starting with the curtain that ends it and what only this era needs. */
  open(era: EraId): void {
    const next = ERAS[ERAS.findIndex(({ id }) => id === era) + 1]?.id;
    const curtain = next ? (ALL_LINES.get(`era-${next}`)?.clips ?? []) : [];
    const pools = [...ALL_LINES]
      .filter(
        ([moment, { from, only }]) =>
          comesUp(moment) && (!from || (only ? era === from : reached(era, from))),
      )
      .sort(([, one], [, other]) => Number(other.only ?? false) - Number(one.only ?? false))
      .flatMap(([, lines]) => poolOf(lines, era));
    for (const clip of [...curtain, ...pools]) {
      if (!this.asked.has(clip)) {
        this.asked.add(clip);
        this.queue.push(clip);
      }
    }
    while (this.lanes < LANES && this.queue.length > 0) {
      this.lanes += 1;
      void this.fetchAll();
    }
  }

  /** Has the game itself wait for these, because he says one of them the moment it opens. */
  preload(clips: ReadonlyArray<string>, { load }: Phaser.Scene): void {
    for (const clip of clips) {
      load.audio(keyOf(clip), fileOf(clip));
    }
  }

  has(clip: string, { cache }: Phaser.Scene): boolean {
    return this.files.has(clip) || cache.audio.exists(keyOf(clip));
  }

  /** Decodes these now, so that he can say them at once. Only for what he is about to say. */
  prepare(clips: ReadonlyArray<string>, scene: Phaser.Scene): void {
    for (const clip of clips) {
      if (!this.warm.has(clip) && !scene.cache.audio.exists(keyOf(clip))) {
        this.warm.set(clip, this.ready(clip, scene));
      }
    }
  }

  /** The recording, ready to play. Fetches it first if it has not arrived. Null if it cannot be had. */
  async decode(clip: string, scene: Phaser.Scene): Promise<string | null> {
    const { audio } = scene.cache;
    const key = keyOf(clip);
    if (audio.exists(key)) {
      return key;
    }
    const buffer = await (this.warm.get(clip) ?? this.ready(clip, scene));
    this.warm.delete(clip);
    if (!buffer) {
      return null;
    }
    audio.add(key, buffer);
    return key;
  }

  drop(clip: string, { cache }: Phaser.Scene): void {
    cache.audio.remove(keyOf(clip));
  }

  private async ready(clip: string, { sound }: Phaser.Scene): Promise<AudioBuffer | null> {
    if (!("context" in sound)) {
      return null;
    }
    if (!this.files.has(clip)) {
      this.asked.add(clip);
      this.queue = this.queue.filter((each) => each !== clip);
      await this.fetch(clip);
    }
    const file = this.files.get(clip);
    try {
      return file ? await sound.context.decodeAudioData(file.slice(0)) : null;
    } catch {
      return null;
    }
  }

  private async fetchAll(): Promise<void> {
    for (let clip = this.queue.shift(); clip !== undefined; clip = this.queue.shift()) {
      await this.fetch(clip);
    }
    this.lanes -= 1;
  }

  private fetch(clip: string): Promise<void> {
    const flying = this.flying.get(clip) ?? this.download(clip);
    this.flying.set(clip, flying);
    return flying;
  }

  private async download(clip: string): Promise<void> {
    try {
      const response = await fetch(fileOf(clip));
      if (response.ok) {
        this.files.set(clip, await response.arrayBuffer());
      }
    } catch {
      // Asked for again when the next era opens.
      this.asked.delete(clip);
    }
    this.flying.delete(clip);
  }
}
