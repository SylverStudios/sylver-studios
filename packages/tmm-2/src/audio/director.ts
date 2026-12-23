import type Phaser from "phaser";
import { Voice, VOICE_CLIPS } from "./voice.ts";
import type { VoiceMoment } from "./voice.ts";
import { MECHANIC_ASSETS } from "../mechanics/assets.ts";
import type { EraId } from "../economy/eras.ts";
import { MUSIC, tracksOf } from "./music.ts";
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
  private readonly tracks = new Map<string, { sound: Track; level: number }>();
  private era: EraId | null = null;
  private started = false;
  private duckUntil = 0;
  private readonly voice = new Voice();
  private line: Track | null = null;
  private lineMs = 0;

  constructor(scene: Phaser.Scene, settings: Readonly<Settings>) {
    this.scene = scene;
    this.settings = settings;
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
    this.started = true;
  }

  /** Changes the music when the era does. Tracks load as their era comes and fade in when ready. */
  follow(era: EraId): void {
    if (era === this.era) {
      return;
    }
    this.era = era;
    const { cache, load } = this.scene;
    const missing = tracksOf(era).filter((track) => !cache.audio.exists(track));
    for (const track of missing) {
      load.audio(track, `audio/${track}.mp3`);
    }
    if (missing.length > 0) {
      load.start();
    }
  }

  /** One track plays while you work; the other takes over when you idle. */
  update(deltaMs: number, idle: boolean): void {
    // A busy browser can report the end of a clip seconds late.
    this.lineMs -= deltaMs;
    if (this.lineMs <= 0) {
      this.hush();
    }
    const wanted = this.era && MUSIC[this.era][idle ? "idle" : "work"];
    if (
      this.started &&
      wanted &&
      !this.tracks.has(wanted) &&
      this.scene.cache.audio.exists(wanted)
    ) {
      const sound = this.scene.sound.add(wanted, { loop: true, volume: 0 });
      sound.play();
      this.tracks.set(wanted, { sound, level: 0 });
    }
    const { musicOn, music } = this.settings;
    const talking = this.line ? UNDER_VOICE.music : 1;
    const ducked = performance.now() < this.duckUntil ? 0.25 : talking;
    for (const [key, track] of this.tracks) {
      const target = musicOn && key === wanted ? MUSIC_VOLUME * music * ducked : 0;
      const speed = ducked < 1 ? 12 : 1.5;
      track.level += (target - track.level) * (1 - Math.exp((-speed * deltaMs) / 1000));
      track.sound.setVolume(track.level);
      if (target === 0 && track.level < 0.001 && !this.plays(key)) {
        track.sound.destroy();
        this.tracks.delete(key);
      }
    }
  }

  private plays(track: string): boolean {
    return this.era !== null && tracksOf(this.era).includes(track);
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
