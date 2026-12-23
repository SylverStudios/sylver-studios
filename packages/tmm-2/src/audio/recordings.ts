import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import { ERAS } from "../economy/eras.ts";
import { ALL_LINES, poolOf } from "./voice.ts";

const keyOf = (clip: string): string => `voice-${clip}`;

/**
 * His recordings, kept as the small files they arrive as. Decoded, they would take ten times the
 * memory, so each is decoded as he says it and dropped afterwards.
 */
export class Recordings {
  private readonly scene: Phaser.Scene;
  private readonly asked = new Set<string>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /** Fetches what an era can need, in the background, after what it cannot do without. */
  open(era: EraId): void {
    const { load } = this.scene;
    const next = ERAS[ERAS.findIndex(({ id }) => id === era) + 1]?.id;
    const curtain = next ? (ALL_LINES.get(`era-${next}`)?.clips ?? []) : [];
    const pools = [...ALL_LINES.values()].flatMap((lines) => poolOf(lines, era));
    const wanted = new Set([...curtain, ...pools]);
    const missing = [...wanted].filter((clip) => !this.asked.has(clip) && !this.has(clip));
    for (const clip of missing) {
      this.asked.add(clip);
      load.binary(keyOf(clip), `audio/voice/${clip}.mp3`);
    }
    if (missing.length > 0) {
      load.start();
    }
  }

  has(clip: string): boolean {
    return this.scene.cache.binary.exists(keyOf(clip));
  }

  /** The recording, ready to play. Null if this browser cannot. */
  async decode(clip: string): Promise<string | null> {
    const { sound, cache } = this.scene;
    const key = keyOf(clip);
    if (!("context" in sound)) {
      return null;
    }
    try {
      const file = cache.binary.get(key) as ArrayBuffer;
      cache.audio.add(key, await sound.context.decodeAudioData(file.slice(0)));
      return key;
    } catch {
      return null;
    }
  }

  drop(clip: string): void {
    this.scene.cache.audio.remove(keyOf(clip));
  }
}
