import type { EraId } from "../economy/eras.ts";
import {
  barSeconds,
  LAYERS,
  LOOP_LEAD,
  MUSIC,
  STINGS,
  TEMPO,
  tracksOf,
  untilNextBar,
} from "./music.ts";
import type { LayerName, StingName } from "./music.ts";

interface Sound {
  readonly duration: number;
  readonly seek: number;
  addMarker(marker: {
    name: string;
    start: number;
    duration: number;
    config: { loop: boolean };
  }): void;
  play(marker: string, config: PlayConfig & { loop: boolean }): void;
  play(config: PlayConfig): void;
  setVolume(volume: number): void;
  destroy(): void;
}

interface PlayConfig {
  volume: number;
  rate?: number;
  delay?: number;
}

/** The parts of a Phaser scene that music needs. */
export interface Studio {
  cache: { audio: { exists(file: string): boolean; remove(file: string): void } };
  load: { audio(file: string, url: string): void; start(): void };
  sound: { add(file: string): Sound };
}

interface Playing {
  sound: Sound;
  era: EraId;
  level: number;
}

export interface Conducting {
  idle: boolean;
  /** How loud the loops are, from 0 to 1, after settings and ducking. */
  loops: number;
  /** The same for a sting, which big moments do not duck. */
  sting: number;
  /** How fast levels move, per second. */
  speed: number;
}

const LAYER_NAMES = ["frenzy", "heat"] as const;
const SILENT = 0.001;
const CUT_SPEED = 12;

/** Plays the score: a pair of loops for each era, percussion on top of them, and stings that stop them. */
export class Band {
  private readonly scene: Studio;
  private readonly playing = new Map<string, Playing>();
  private readonly asked = new Set<string>();
  private readonly layers: Record<LayerName, number> = { frenzy: 0, heat: 0 };
  private era: EraId | null = null;
  private started = false;
  private next: StingName | null = null;
  private sting: { sound: Sound; msLeft: number } | null = null;

  constructor(scene: Studio) {
    this.scene = scene;
  }

  start(): void {
    this.started = true;
  }

  /** Whether a sting has the floor. */
  get stinging(): boolean {
    return this.sting !== null || this.next !== null;
  }

  follow(era: EraId): void {
    if (era === this.era) {
      return;
    }
    const moved = this.era !== null && this.started;
    this.era = era;
    this.load(...tracksOf(era), STINGS.era);
    if (moved) {
      this.play("era");
    }
  }

  /** Loads files ahead of the moment that needs them. */
  load(...files: ReadonlyArray<string>): void {
    const { cache, load } = this.scene;
    const missing = files.filter((file) => !cache.audio.exists(file) && !this.asked.has(file));
    for (const file of missing) {
      this.asked.add(file);
      load.audio(file, `audio/${file}.mp3`);
    }
    if (missing.length > 0) {
      load.start();
    }
  }

  /** Plays a sting as soon as it has loaded. The loops stop for it and come back afterwards. */
  play(name: StingName): void {
    this.next = name;
    this.load(STINGS[name]);
  }

  /** Brings a layer in, from 0 for silent to 1 for full. The first call loads it, even at 0. */
  setLayer(name: LayerName, level: number): void {
    this.layers[name] = level;
    this.load(LAYERS[name].file);
  }

  update(deltaMs: number, conducting: Conducting): void {
    const { era } = this;
    if (!era || !this.started) {
      return;
    }
    this.updateSting(deltaMs, conducting.sting, era);
    if (!this.sting) {
      this.startLoops(era, conducting);
      this.startLayers(era);
    }
    const speed = this.sting ? CUT_SPEED : conducting.speed;
    const ease = 1 - Math.exp((-speed * deltaMs) / 1000);
    for (const [file, track] of this.playing) {
      const target = this.sting ? 0 : conducting.loops * this.share(file, track, conducting.idle);
      track.level += (target - track.level) * ease;
      track.sound.setVolume(track.level);
      if (track.level < SILENT && !this.wanted(file, track)) {
        this.drop(file, track);
      }
    }
  }

  private updateSting(deltaMs: number, volume: number, era: EraId): void {
    if (this.next && this.has(STINGS[this.next])) {
      const sound = this.scene.sound.add(STINGS[this.next]);
      const rate = 2 ** (TEMPO[era].key / 12);
      this.sting?.sound.destroy();
      sound.play({ volume, rate });
      this.sting = { sound, msLeft: (sound.duration * 1000) / rate };
      this.next = null;
    }
    if (this.sting) {
      this.sting.sound.setVolume(volume);
      this.sting.msLeft -= deltaMs;
      if (this.sting.msLeft <= 0) {
        this.sting.sound.destroy();
        this.sting = null;
      }
    }
  }

  /** Starts both of an era's loops at once, so that they stay in step while only one is heard. */
  private startLoops(era: EraId, { idle, loops }: Conducting): void {
    const { work, idle: resting } = MUSIC[era];
    if (this.playing.has(work) || !this.has(work) || !this.has(resting)) {
      return;
    }
    const silent = [...this.playing.values()].every(({ level }) => level < SILENT);
    const { bpm, bars } = TEMPO[era];
    for (const [file, length, heard] of [
      [work, bars.work, !idle],
      [resting, bars.idle, idle],
    ] as const) {
      const level = silent && heard ? loops : 0;
      const sound = this.loop(file, length * barSeconds(bpm), { volume: level });
      this.playing.set(file, { sound, era, level });
    }
  }

  private startLayers(era: EraId): void {
    const lead = this.playing.get(MUSIC[era].work);
    if (!lead) {
      return;
    }
    for (const name of LAYER_NAMES) {
      const { file, bpm, bars } = LAYERS[name];
      if (this.layers[name] > 0 && !this.playing.has(file) && this.has(file)) {
        const sound = this.loop(file, bars * barSeconds(bpm), {
          volume: 0,
          rate: TEMPO[era].bpm / bpm,
          delay: untilNextBar(lead.sound.seek, TEMPO[era].bpm),
        });
        this.playing.set(file, { sound, era, level: 0 });
      }
    }
  }

  private loop(file: string, duration: number, config: PlayConfig): Sound {
    const sound = this.scene.sound.add(file);
    sound.addMarker({ name: "loop", start: LOOP_LEAD, duration, config: { loop: true } });
    sound.play("loop", { ...config, loop: true });
    return sound;
  }

  /** How much of the loops' volume a track should have now. */
  private share(file: string, { era }: Playing, idle: boolean): number {
    if (era !== this.era) {
      return 0;
    }
    const layer = LAYER_NAMES.find((name) => LAYERS[name].file === file);
    return layer ? this.layers[layer] : Number(file === MUSIC[era][idle ? "idle" : "work"]);
  }

  private wanted(file: string, track: Playing): boolean {
    return (
      track.era === this.era &&
      (tracksOf(track.era).includes(file) || this.share(file, track, false) > 0)
    );
  }

  private has(file: string): boolean {
    return this.scene.cache.audio.exists(file);
  }

  /** Decoded music is large, so an era's loops leave memory with it. */
  private drop(file: string, { sound, era }: Playing): void {
    sound.destroy();
    this.playing.delete(file);
    if (era !== this.era && tracksOf(era).includes(file)) {
      this.scene.cache.audio.remove(file);
      this.asked.delete(file);
    }
  }
}
