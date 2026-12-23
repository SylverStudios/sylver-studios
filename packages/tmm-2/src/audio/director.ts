import type Phaser from "phaser";
import { boolean, object, parseJson, pipe, safeParse, string } from "valibot";
import { Voice, VOICE_CLIPS } from "./voice.ts";
import type { VoiceMoment } from "./voice.ts";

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
export type SoundKey = (typeof SOUNDS)[number];

type MusicKey = "music-march" | "music-lounge";

type Track = Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound | Phaser.Sound.NoAudioSound;

const settingsSchema = pipe(string(), parseJson(), object({ sound: boolean(), music: boolean() }));

const SETTINGS_KEY = "tmm2.audio";
/** Room for a voice, a cannon and a brass band at once without clipping. */
const MASTER_VOLUME = 0.75;
const MUSIC_VOLUME = 0.32;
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
  soundOn = true;
  musicOn = true;
  private readonly scene: Phaser.Scene;
  private readonly lastPlayed = new Map<SoundKey, number>();
  private readonly tracks = new Map<MusicKey, Track>();
  private current: MusicKey = "music-march";
  private readonly levels = { "music-march": 0, "music-lounge": 0 };
  private duckUntil = 0;
  private readonly voice = new Voice();
  private line: Track | null = null;
  private lineMs = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    scene.sound.volume = MASTER_VOLUME;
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
    for (const clip of VOICE_CLIPS) {
      scene.load.audio(`voice-${clip}`, `audio/voice/${clip}.mp3`);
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
    this.scene.sound.play(key, {
      volume: volume * (this.line ? UNDER_VOICE.effects : 1),
      rate: rate * (0.97 + Math.random() * 0.06),
    });
  }

  /** Gives Trump the chance to say something. Call it before the effects it should be heard over. */
  speak(moment: VoiceMoment): boolean {
    if (!this.soundOn) {
      return false;
    }
    const clip = this.voice.pick(moment, performance.now(), this.line !== null);
    if (!clip) {
      return false;
    }
    this.hush();
    const line = this.scene.sound.add(`voice-${clip}`);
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
    // A busy browser can report the end of a clip seconds late.
    this.lineMs -= deltaMs;
    if (this.lineMs <= 0) {
      this.hush();
    }
    this.current = idle ? "music-lounge" : "music-march";
    const talking = this.line ? UNDER_VOICE.music : 1;
    const ducked = performance.now() < this.duckUntil ? 0.25 : talking;
    for (const [key, track] of this.tracks) {
      const target = this.musicOn && key === this.current ? MUSIC_VOLUME * ducked : 0;
      const speed = ducked < 1 ? 12 : 1.5;
      this.levels[key] += (target - this.levels[key]) * (1 - Math.exp((-speed * deltaMs) / 1000));
      track.setVolume(this.levels[key]);
    }
  }

  toggleSound(): void {
    this.soundOn = !this.soundOn;
    this.hush();
    this.saveSettings();
  }

  toggleMusic(): void {
    this.musicOn = !this.musicOn;
    this.saveSettings();
  }

  private hush(): void {
    if (this.line) {
      this.line.destroy();
      this.line = null;
      this.voice.finished(performance.now());
    }
  }

  private saveSettings(): void {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ sound: this.soundOn, music: this.musicOn }),
    );
  }
}
