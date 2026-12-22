import type Phaser from "phaser";
import { boolean, object, parseJson, pipe, safeParse, string } from "valibot";

export const SOUNDS = [
  "click-coin",
  "click-bill",
  "coin-land",
  "withdrawal",
  "hire",
  "raise",
  "fired",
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
export type SoundKey = (typeof SOUNDS)[number];
/**
 * Real recordings of Trump, as files in public/audio. A line with no file yet is
 * silent, so a clip goes live by adding it here.
 */
const VOICE_CLIPS: Partial<Record<"youre-fired", string>> = {};
type VoiceKey = keyof typeof VOICE_CLIPS;

type MusicKey = "music-march" | "music-lounge";

type Track = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound | Phaser.Sound.NoAudioSound;

const settingsSchema = pipe(string(), parseJson(), object({ sound: boolean(), music: boolean() }));

const SETTINGS_KEY = "tmm2.audio";
const MUSIC_VOLUME = 0.32;
const MIN_GAP_MS: Partial<Record<SoundKey, number>> = {
  "click-coin": 35,
  "click-bill": 35,
  "coin-land": 45,
  withdrawal: 120,
  rent: 150,
  "ui-hover": 60,
};

export class AudioDirector {
  soundOn = true;
  musicOn = true;
  private readonly scene: Phaser.Scene;
  private readonly lastPlayed = new Map<SoundKey, number>();
  private readonly tracks = new Map<MusicKey, Track>();
  private current: MusicKey = "music-march";
  private readonly levels = { "music-march": 0, "music-lounge": 0 };
  private duckUntil = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const saved = safeParse(settingsSchema, localStorage.getItem(SETTINGS_KEY));
    if (saved.success) {
      this.soundOn = saved.output.sound;
      this.musicOn = saved.output.music;
    }
  }

  static preload(scene: Phaser.Scene): void {
    for (const key of [...SOUNDS, "music-march", "music-lounge"]) {
      scene.load.audio(key, `audio/${key}.mp3`);
    }
    for (const [key, file] of Object.entries(VOICE_CLIPS)) {
      scene.load.audio(`voice-${key}`, `audio/${file}`);
    }
  }

  play(key: SoundKey, volume = 1, rate = 1): void {
    if (!this.soundOn) {
      return;
    }
    const now = performance.now();
    if (now - (this.lastPlayed.get(key) ?? -Infinity) < (MIN_GAP_MS[key] ?? 0)) {
      return;
    }
    this.lastPlayed.set(key, now);
    this.scene.sound.play(key, { volume, rate: rate * (0.97 + Math.random() * 0.06) });
  }

  /** Trump says it, if there is a recording of him saying it. */
  speak(key: VoiceKey): void {
    if (this.soundOn && VOICE_CLIPS[key]) {
      this.scene.sound.play(`voice-${key}`);
    }
  }

  /** Drops the music under a big moment. */
  duck(ms: number): void {
    this.duckUntil = Math.max(this.duckUntil, performance.now() + ms);
  }

  startMusic(): void {
    for (const key of ["music-march", "music-lounge"] as const) {
      if (this.tracks.has(key)) {
        continue;
      }
      const track = this.scene.sound.add(key, { loop: true, volume: 0 });
      track.play();
      this.tracks.set(key, track);
    }
  }

  /** The march plays while you work; the lounge band takes over when you idle. */
  update(deltaMs: number, idle: boolean): void {
    this.current = idle ? "music-lounge" : "music-march";
    const ducked = performance.now() < this.duckUntil ? 0.25 : 1;
    for (const [key, track] of this.tracks) {
      const target = this.musicOn && key === this.current ? MUSIC_VOLUME * ducked : 0;
      const speed = ducked < 1 ? 12 : 1.5;
      this.levels[key] += (target - this.levels[key]) * (1 - Math.exp((-speed * deltaMs) / 1000));
      track.setVolume(this.levels[key]);
    }
  }

  toggleSound(): void {
    this.soundOn = !this.soundOn;
    this.saveSettings();
  }

  toggleMusic(): void {
    this.musicOn = !this.musicOn;
    this.saveSettings();
  }

  private saveSettings(): void {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ sound: this.soundOn, music: this.musicOn }),
    );
  }
}
