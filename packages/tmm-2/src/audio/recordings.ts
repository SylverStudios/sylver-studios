import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import { ERAS, reached } from "../economy/eras.ts";
import { ALL_LINES, poolOf } from "./voice.ts";

/** Few enough at a time to leave room for the music. */
const LANES = 3;

/**
 * His recordings, kept as the small files they arrive as. Decoded, they would take ten times the
 * memory, so each is decoded as he says it and dropped afterwards.
 */
export class Recordings {
  private readonly files = new Map<string, ArrayBuffer>();
  private readonly asked = new Set<string>();
  private queue: Array<string> = [];
  private lanes = 0;

  /** Fetches what an era can need, in the background, starting with the curtain that ends it. */
  open(era: EraId): void {
    const next = ERAS[ERAS.findIndex(({ id }) => id === era) + 1]?.id;
    const curtain = next ? (ALL_LINES.get(`era-${next}`)?.clips ?? []) : [];
    const pools = [...ALL_LINES.values()]
      .filter(({ from }) => !from || reached(era, from))
      .flatMap((lines) => poolOf(lines, era));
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

  has(clip: string): boolean {
    return this.files.has(clip);
  }

  /** The recording, ready to play. Null if this browser cannot. */
  async decode(clip: string, { sound, cache }: Phaser.Scene): Promise<string | null> {
    const file = this.files.get(clip);
    if (!file || !("context" in sound)) {
      return null;
    }
    const key = `voice-${clip}`;
    try {
      cache.audio.add(key, await sound.context.decodeAudioData(file.slice(0)));
      return key;
    } catch {
      return null;
    }
  }

  drop(clip: string, { cache }: Phaser.Scene): void {
    cache.audio.remove(`voice-${clip}`);
  }

  private async fetchAll(): Promise<void> {
    for (let clip = this.queue.shift(); clip !== undefined; clip = this.queue.shift()) {
      try {
        const response = await fetch(`audio/voice/${clip}.mp3`);
        if (response.ok) {
          this.files.set(clip, await response.arrayBuffer());
        }
      } catch {
        // Asked for again when the next era opens.
        this.asked.delete(clip);
      }
    }
    this.lanes -= 1;
  }
}
