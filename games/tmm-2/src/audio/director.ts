import type Phaser from "phaser";
import { ALL_LINES, Voice } from "./voice.ts";
import type { Rank, Utterance, VoiceMoment } from "./voice.ts";
import { Hearing, SOON_MS } from "./hearing.ts";
import { loudness } from "./loudness.ts";
import { Recordings } from "./recordings.ts";
import { MECHANIC_ASSETS } from "../mechanics/assets.ts";
import type { EraId } from "../economy/eras.ts";
import { ERAS } from "../economy/eras.ts";
import { Band } from "./band.ts";
import type { LayerName, StingName } from "./music.ts";
import type { Settings } from "../settings.ts";

export const SOUNDS = [
  "click-coin",
  "click-bill",
  "coin-land",
  "withdrawal",
  "hire",
  "fired",
  "turn",
  "raise",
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
/**
 * Longer than this to get a line ready, and the moment for it has gone. A slow phone can take
 * seconds. A curtain or the ending is never given up on.
 */
const PATIENCE_MS: Readonly<Record<Rank, number>> = {
  bark: 1500,
  remark: 2000,
  moment: 8000,
  showpiece: Infinity,
};
/** One of these is his first line, as soon as the game opens. */
const GREETINGS: ReadonlyArray<VoiceMoment> = ["inherit", "welcome-back"];
/** What somebody new hears soonest after that. */
const FIRST_LINES: ReadonlyArray<VoiceMoment> = ["golden"];
const MIN_GAP_MS: Partial<Record<SoundKey, number>> = {
  "click-coin": 35,
  "click-bill": 35,
  "coin-land": 45,
  withdrawal: 120,
  rent: 150,
  "ui-hover": 60,
};

/** Everything that is neither music nor him. */
const EFFECTS = new Set<string>();

/** These outlive a run, so a new one neither repeats the last one nor fetches it again. */
const VOICE = new Voice();
const RECORDINGS = new Recordings();

/** What he can say for a moment, or only the first of what he goes through in order. */
const clipsOf = (moment: VoiceMoment): ReadonlyArray<string> => {
  const { clips = [], inOrder = false } = ALL_LINES.get(moment) ?? {};
  return inOrder ? clips.slice(0, 1) : clips;
};

export class AudioDirector {
  private readonly settings: Readonly<Settings>;
  private readonly scene: Phaser.Scene;
  private readonly lastPlayed = new Map<SoundKey, number>();
  private readonly band: Band;
  /** Null where the browser has no clock for sound to wait on. */
  private readonly hearing: Hearing | null;
  /** What a press asked for before the sound had started. */
  private held = new Map<SoundKey, { volume: number; rate: number; at: number }>();
  private duckUntil = 0;
  private era: EraId = "trust-fund-kid";
  /** What he is saying. It has no sound until it has been decoded. */
  private line: (Utterance & { moment: VoiceMoment; at: number; sound: Track | null }) | null =
    null;
  private lineMs = 0;
  /** He is asleep, and says nothing until he is woken. */
  private asleep = false;
  /** How often he has been clicked, when last asked. */
  private clicks: number | null = null;
  /** How loud what he is saying is, by how far into it he is. */
  private heard: (seconds: number) => number = () => 0;

  constructor(scene: Phaser.Scene, settings: Readonly<Settings>) {
    this.scene = scene;
    this.settings = settings;
    this.band = new Band(scene);
    scene.sound.volume = MASTER_VOLUME;
    this.hearing =
      "context" in scene.sound
        ? new Hearing(scene.sound.context, (over) => this.resume(over))
        : null;
    scene.events.once("shutdown", () => {
      this.hearing?.stop();
      this.hush();
    });
  }

  /** The sound is back. What began before it went is over, and what was pressed to bring it back is due. */
  private resume(over: number | null): void {
    if (over !== null) {
      for (const sound of this.scene.sound.getAllPlaying()) {
        if (EFFECTS.has(sound.key)) {
          sound.destroy();
        }
      }
      if (this.line && this.line.at < over) {
        this.hush();
      }
    }
    const { held } = this;
    this.held = new Map();
    for (const [key, { volume, rate, at }] of held) {
      if (performance.now() - at < SOON_MS) {
        this.play(key, volume, rate);
      }
    }
  }

  static preload(scene: Phaser.Scene): void {
    const own = MECHANIC_ASSETS.flatMap(({ sounds = [] }) => sounds);
    for (const key of [...SOUNDS, ...own]) {
      EFFECTS.add(key);
      scene.load.audio(key, `audio/${key}.mp3`);
    }
    RECORDINGS.preload(GREETINGS.flatMap(clipsOf), scene);
  }

  play(key: SoundKey, volume = 1, rate = 1): void {
    const { soundOn, effects } = this.settings;
    // One that did not download is missed. It must not stop whatever it was for.
    if (!soundOn || effects === 0 || !this.scene.cache.audio.exists(key)) {
      return;
    }
    if (key === "fanfare" && this.musicVolume > 0 && this.band.stinging) {
      return;
    }
    const now = performance.now();
    if (this.hearing && !this.hearing.on) {
      if (this.hearing.soon) {
        this.held.set(key, { volume, rate, at: now });
      }
      return;
    }
    if (now - (this.lastPlayed.get(key) ?? -Infinity) < (MIN_GAP_MS[key] ?? 0)) {
      return;
    }
    this.lastPlayed.set(key, now);
    this.scene.sound.play(key, {
      volume: volume * effects * (this.line?.sound ? UNDER_VOICE.effects : 1),
      rate: rate * (0.97 + Math.random() * 0.06),
    });
  }

  /**
   * Gives Trump the chance to say something, and returns the clip if he takes it. Call it before the
   * effects it should be heard over. `not` is a clip that would be one too many.
   */
  speak(moment: VoiceMoment, not?: string): string | null {
    if (
      (this.asleep && moment !== "woken") ||
      this.muzzled ||
      (this.hearing && !this.hearing.on && !this.hearing.soon)
    ) {
      return null;
    }
    const said = VOICE.pick(moment, {
      now: performance.now(),
      era: this.era,
      talking: this.line?.rank ?? null,
      ready: (clip) => RECORDINGS.has(clip, this.scene),
      not,
    });
    if (!said) {
      return null;
    }
    this.hush();
    void this.say({ ...said, moment, at: performance.now(), sound: null });
    return said.clip;
  }

  private async say(line: NonNullable<AudioDirector["line"]>): Promise<void> {
    this.line = line;
    this.lineMs = PATIENCE_MS[line.prompt ? "remark" : line.rank];
    const key = await RECORDINGS.decode(line.clip, this.scene);
    if (this.line !== line) {
      RECORDINGS.drop(line.clip, this.scene);
      return;
    }
    if (!key) {
      this.hush();
      return;
    }
    const sound: Track = this.scene.sound.add(key, { volume: this.settings.voice });
    line.sound = sound;
    this.lineMs = sound.duration * 1000 + 100;
    sound.once("complete", () => this.line === line && this.hush());
    const samples = "audioBuffer" in sound ? sound.audioBuffer : null;
    this.heard = samples ? loudness(samples.getChannelData(0), samples.sampleRate) : () => 0.5;
    sound.play();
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
    this.era = era;
    this.band.follow(era);
    RECORDINGS.open(era);
    const next = ERAS[ERAS.findIndex(({ id }) => id === era) + 1]?.id;
    if (next && next !== "trust-fund-kid") {
      this.prepare(`era-${next}`);
    }
    if (era === "trust-fund-kid") {
      this.prepare(...FIRST_LINES);
    }
  }

  /** Gets the lines for these ready to be said at once. Decoded they are large, so only for what comes next. */
  prepare(...moments: ReadonlyArray<VoiceMoment>): void {
    RECORDINGS.prepare(moments.flatMap(clipsOf), this.scene);
  }

  /** Whether he is saying something, or about to. */
  get talking(): boolean {
    return this.line !== null;
  }

  /** What he is saying, and what about, once it can be heard. */
  get saying(): { moment: VoiceMoment; clip: string } | null {
    return this.line?.sound ? this.line : null;
  }

  /** How loud his voice is right now, from 0 to 1, or null when nothing of his is playing. */
  get voice(): number | null {
    const sound = this.line?.sound;
    return sound ? this.heard(sound.seek) : null;
  }

  /** Whether he has been told to keep quiet. */
  get muzzled(): boolean {
    return !this.settings.soundOn || this.settings.voice === 0;
  }

  /** Whether the player has left anything switched on. */
  get audible(): boolean {
    const { soundOn, effects } = this.settings;
    return !this.muzzled || (soundOn && effects > 0) || this.musicVolume > 0;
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

  /** The music builds as `clicks`, all of them so far, goes up. There is none while he is asleep. */
  update(deltaMs: number, { clicks, asleep }: { clicks: number; asleep: boolean }): void {
    this.asleep = asleep;
    // A busy browser can report the end of a clip seconds late.
    this.lineMs -= deltaMs;
    if (this.lineMs <= 0) {
      this.hush();
    }
    const talking = this.line?.sound ? UNDER_VOICE.music : 1;
    const ducked = performance.now() < this.duckUntil ? 0.25 : talking;
    this.band.update(deltaMs, {
      clicks: Math.max(0, clicks - (this.clicks ?? clicks)),
      loops: asleep ? 0 : MUSIC_VOLUME * this.musicVolume * ducked,
      sting: STING_VOLUME * this.musicVolume * talking,
      speed: ducked < 1 ? 12 : 1.5,
    });
    this.clicks = clicks;
  }

  private get musicVolume(): number {
    return this.settings.musicOn ? this.settings.music : 0;
  }

  /** Stops talking at once. */
  hush(): void {
    if (this.line) {
      this.line.sound?.destroy();
      RECORDINGS.drop(this.line.clip, this.scene);
      this.line = null;
      VOICE.finished(performance.now());
    }
  }
}
