import type Phaser from "phaser";
import { Voice, VOICE_CLIPS } from "./voice.ts";
import type { VoiceMoment } from "./voice.ts";
import { MECHANIC_ASSETS } from "../mechanics/assets.ts";
import type { EraId } from "../economy/eras.ts";
import { Band } from "./band.ts";
import type { LayerName, StingName } from "./music.ts";
import type { Settings } from "../settings.ts";

export const SOUNDS = [
  "click-coin",
  "click-bill",
  "coin-land",
  "withdrawal",
  "hire",
  "raise",
  "fired",
  "turn",
  "flip",
  "mint-upgrade",
  "buy-property",
  "build-thud",
  "denied",
  "ui-hover",
  "ui-press",
  "fanfare",
  "crowd-cheer",
  "jackpot",
  "news-stinger",
  "rent",
  "whoosh",
] as const;
/** The game's own effects, and any that a mechanic brings, as "<mechanic>/<sound>". */
export type SoundKey = (typeof SOUNDS)[number] | `${string}/${string}`;

type Track = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound | Phaser.Sound.NoAudioSound;

/** Room for a voice, a cannon and a brass band at once without clipping. */
const MASTER_VOLUME = 0.75;
const MUSIC_VOLUME = 0.45;
const STING_VOLUME = 0.8;
/** How far everything else steps back while he talks. */
const UNDER_VOICE = { music: 0.4, effects: 0.5 };
const MIN_GAP_MS: Partial<Record<SoundKey, number>> = {
  "click-coin": 35,
  "click-bill": 35,
  "coin-land": 45,
  withdrawal: 120,
  rent: 150,
  "ui-hover": 60,
};

export class AudioDirector {
  onSpeak: ((ms: number) => void) | null = null;
  private readonly settings: Readonly<Settings>;
  private readonly scene: Phaser.Scene;
  private readonly lastPlayed = new Map<SoundKey, number>();
  private readonly band: Band;
  private duckUntil = 0;
  private readonly voice = new Voice();
  private line: Track | null = null;
  private lineMs = 0;

  constructor(scene: Phaser.Scene, settings: Readonly<Settings>) {
    this.scene = scene;
    this.settings = settings;
    this.band = new Band(scene);
    scene.sound.volume = MASTER_VOLUME;
  }

  static preload(scene: Phaser.Scene): void {
    const own = MECHANIC_ASSETS.flatMap(({ sounds = [] }) => sounds);
    for (const key of [...SOUNDS, ...own]) {
      scene.load.audio(key, `audio/${key}.mp3`);
    }
    for (const clip of VOICE_CLIPS) {
      scene.load.audio(`voice-${clip}`, `audio/voice/${clip}.mp3`);
    }
  }

  play(key: SoundKey, volume = 1, rate = 1): void {
    const { soundOn, effects } = this.settings;
    if (!soundOn || effects === 0) {
      return;
    }
    if (key === "fanfare" && this.musicVolume > 0 && this.band.stinging) {
      return;
    }
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? -Infinity) < (MIN_GAP_MS[key] ?? 0)) {
      return;
    }
    this.lastPlayed.set(key, now);
    this.scene.sound.play(key, {
      volume: volume * effects * (this.line ? UNDER_VOICE.effects : 1),
      rate: rate * (0.97 + Math.random() * 0.06),
    });
  }

  /** Gives Trump the chance to say something. Call it before the effects it should be heard over. */
  speak(moment: VoiceMoment): boolean {
    const { soundOn, voice } = this.settings;
    if (!soundOn || voice === 0) {
      return false;
    }
    const clip = this.voice.pick(moment, performance.now(), this.line !== null);
    if (!clip) {
      return false;
    }
    this.hush();
    const line = this.scene.sound.add(`voice-${clip}`, { volume: voice });
    this.line = line;
    this.lineMs = line.duration * 1000 + 100;
    line.once("complete", () => this.hush());
    line.play();
    this.onSpeak?.(line.duration * 1000);
    return true;
  }

  /** The buzzer for a purchase that bounced. */
  deny(): void {
    this.speak("cannot-afford");
    this.play("denied", 0.45);
  }

  /** Drops the music under a big moment. */
  duck(ms: number): void {
    this.duckUntil = Math.max(this.duckUntil, performance.now() + ms);
  }

  startMusic(): void {
    this.band.start();
  }

  /** Changes the music when the era does, with a fanfare in between. */
  follow(era: EraId): void {
    this.band.follow(era);
  }

  /** Stops the music for a piece that plays once. */
  sting(name: StingName): void {
    this.band.play(name);
  }

  /** Whether a sting is playing, or is about to. */
  get stinging(): boolean {
    return this.band.stinging;
  }

  /** Percussion over the era's music, from 0 for none to 1 for full. */
  layer(name: LayerName, level: number): void {
    this.band.setLayer(name, level);
  }

  /** One track plays while you work; the other takes over when you idle. */
  update(deltaMs: number, idle: boolean): void {
    // A busy browser can report the end of a clip seconds late.
    this.lineMs -= deltaMs;
    if (this.lineMs <= 0) {
      this.hush();
    }
    const talking = this.line ? UNDER_VOICE.music : 1;
    const ducked = performance.now() < this.duckUntil ? 0.25 : talking;
    this.band.update(deltaMs, {
      idle,
      loops: MUSIC_VOLUME * this.musicVolume * ducked,
      sting: STING_VOLUME * this.musicVolume * talking,
      speed: ducked < 1 ? 12 : 1.5,
    });
  }

  private get musicVolume(): number {
    return this.settings.musicOn ? this.settings.music : 0;
  }

  /** Stops talking at once. */
  hush(): void {
    if (this.line) {
      this.line.destroy();
      this.line = null;
      this.voice.finished(performance.now());
    }
  }
}
