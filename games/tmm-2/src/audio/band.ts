import type { EraId } from "../economy/eras.ts";
import { Build, PARTS } from "./build.ts";
import type { PartName } from "./build.ts";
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
  /** How far into it to start. */
  seek?: number;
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
  /** How far it has faded in, from 0 to 1. */
  level: number;
}

export interface Conducting {
  /** How many times he has been clicked since the last update. */
  clicks: number;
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
const FADE_SPEED = 1.5;
/** A part opens this many seconds before its first stroke, so that a slow frame does not clip it. */
const AHEAD = 0.045;

/** Plays the score: a calm loop for each era, the parts that clicking adds, percussion on top, and stings that stop them. */
export class Band {
  private readonly scene: Studio;
  private readonly playing = new Map<string, Playing>();
  private readonly asked = new Set<string>();
  private readonly layers: Record<LayerName, number> = { frenzy: 0, heat: 0 };
  private readonly build = new Build();
  private loudness = 0;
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

  /** Plays a sting as soon as it has loaded. The loops stop for it and come back afterward. */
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
    this.build.press(conducting.clicks);
    this.updateSting(deltaMs, conducting.sting, era);
    if (!this.sting) {
      this.startCalm(era, conducting.loops);
      this.startParts(era);
      this.startLayers(era);
    }
    const { bpm, late } = TEMPO[era];
    const at = this.playing.get(MUSIC[era].calm)?.sound.seek ?? 0;
    this.build.update(deltaMs / 1000, ((at - late + AHEAD) * bpm) / 60, bpm / 60);
    const eased = (speed: number): number => 1 - Math.exp((-speed * deltaMs) / 1000);
    this.loudness += (conducting.loops - this.loudness) * eased(conducting.speed);
    const fade = eased(this.sting ? CUT_SPEED : FADE_SPEED);
    for (const [file, track] of this.playing) {
      const wanted = track.era === this.era && !this.sting;
      track.level += ((wanted ? this.share(file) : 0) - track.level) * fade;
      track.sound.setVolume(this.loudness * track.level * this.gain(file, track));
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

  private startCalm(era: EraId, loops: number): void {
    const { calm } = MUSIC[era];
    if (this.playing.has(calm) || !this.has(calm)) {
      return;
    }
    const silent = [...this.playing.values()].every(({ level }) => level < SILENT);
    if (silent) {
      this.loudness = loops;
    }
    const { bpm, bars } = TEMPO[era];
    const level = silent ? 1 : 0;
    const sound = this.loop(calm, bars * barSeconds(bpm), { volume: level * this.loudness });
    this.playing.set(calm, { sound, era, level });
  }

  /** The parts play from the start, unheard, so that each is in step whenever it is wanted. */
  private startParts(era: EraId): void {
    const { calm, parts } = MUSIC[era];
    const lead = this.playing.get(calm);
    if (!lead || !parts) {
      return;
    }
    for (const name of PARTS) {
      const { file, bars } = parts[name];
      if (!this.playing.has(file) && this.has(file)) {
        const length = bars * barSeconds(TEMPO[era].bpm);
        const sound = this.inStep(file, length, lead.sound, (seek) => ({ seek: seek % length }));
        if (sound) {
          this.playing.set(file, { sound, era, level: 1 });
        }
      }
    }
  }

  private startLayers(era: EraId): void {
    const lead = this.playing.get(MUSIC[era].calm);
    if (!lead) {
      return;
    }
    const tempo = TEMPO[era];
    for (const name of LAYER_NAMES) {
      const { file, bpm, bars, late } = LAYERS[name];
      const rate = tempo.bpm / bpm;
      if (this.layers[name] > 0 && !this.playing.has(file) && this.has(file)) {
        const sound = this.inStep(file, bars * barSeconds(bpm), lead.sound, (seek) => ({
          rate,
          // So that both strike together, however late each of them is.
          delay: untilNextBar(seek + late / rate - tempo.late, tempo.bpm),
        }));
        if (sound) {
          this.playing.set(file, { sound, era, level: 0 });
        }
      }
    }
  }

  /**
   * Starts a silent loop at the right place beside another. The clock can tick between asking where
   * the other one is and starting this one, which would leave it a few milliseconds off for good.
   * Then it is stopped again, and the next frame tries.
   */
  private inStep(
    file: string,
    duration: number,
    lead: Sound,
    place: (seek: number) => Partial<PlayConfig>,
  ): Sound | null {
    const { seek } = lead;
    const sound = this.loop(file, duration, { volume: 0, ...place(seek) });
    if (lead.seek === seek) {
      return sound;
    }
    sound.destroy();
    return null;
  }

  private loop(file: string, duration: number, config: PlayConfig): Sound {
    const sound = this.scene.sound.add(file);
    sound.addMarker({ name: "loop", start: LOOP_LEAD, duration, config: { loop: true } });
    sound.play("loop", { ...config, loop: true });
    return sound;
  }

  /** How far a track of this era should be faded in: all the way, unless it is a layer. */
  private share(file: string): number {
    const layer = LAYER_NAMES.find((name) => LAYERS[name].file === file);
    return layer ? this.layers[layer] : 1;
  }

  /** What clicking makes of a track. */
  private gain(file: string, { era }: Playing): number {
    const { calm, parts } = MUSIC[era];
    if (file === calm) {
      return this.build.calm;
    }
    const part: PartName | undefined = PARTS.find((name) => parts?.[name].file === file);
    return part ? this.build.part(part) : 1;
  }

  private wanted(file: string, track: Playing): boolean {
    return track.era === this.era && this.share(file) > 0;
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
