import { AUDIO_BASE } from "../assets/manifest.ts";
import type { AudioEntry } from "../assets/manifest.ts";
import { DUCK, RewardDuck, dbGain } from "./duck.ts";
import { YIELD_DB, mixRole, yieldersTo, yieldsTo } from "./mixRoles.ts";

const LADDER_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19];

const MAX_RATE = new Map<string, number>([["sfx.dna.tick", Math.pow(2, 5 / 12)]]);

export function ladderRate(step: number): number {
  const semis = LADDER_SEMITONES[Math.min(LADDER_SEMITONES.length - 1, Math.max(0, step))] ?? 0;
  return Math.pow(2, semis / 12);
}

export interface PlayOptions {
  rate?: number;
  volume?: number;
  pan?: number;
  jitter?: number;
  endIn?: number;
  /** Play this variant (0-based) instead of a random one: a ladder such as Fever's heat. */
  variant?: number;
}

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  owner?: number;
}

export interface PlayHandle {
  stop(): void;
}

const MIME = new Map<string, string>([
  ["ogg", 'audio/ogg; codecs="vorbis"'],
  ["oga", "audio/ogg"],
  ["opus", 'audio/ogg; codecs="opus"'],
  ["mp3", "audio/mpeg"],
  ["m4a", "audio/mp4"],
  ["aac", "audio/aac"],
  ["wav", "audio/wav"],
  ["webm", 'audio/webm; codecs="opus"'],
]);

export interface ClipWindow {
  delay: number;
  offset: number;
}

export function clipWindow(duration: number, rate: number, endIn?: number): ClipWindow {
  if (endIn === undefined) {
    return { delay: 0, offset: 0 };
  }
  const lead = endIn - duration / rate;
  return { delay: Math.max(0, lead), offset: Math.max(0, -lead) * rate };
}

export function variantFile(file: string, index: number): string {
  const dot = file.lastIndexOf(".");
  return dot < 0 ? `${file}_${index}` : `${file.slice(0, dot)}_${index}${file.slice(dot)}`;
}

export function variantNames(file: string, variants: number): Array<string> {
  return variants > 1
    ? Array.from({ length: variants }, (_, i) => variantFile(file, i + 1))
    : [file];
}

const DECODE_RATE = 48_000;

const MASTER_GAIN = 0.8;

type AutoplayPolicy = "allowed" | "allowed-muted" | "disallowed";

function autoplayPolicy(): AutoplayPolicy | null {
  const nav = navigator as Navigator & { getAutoplayPolicy?: (type: string) => AutoplayPolicy };
  try {
    return typeof nav.getAutoplayPolicy === "function"
      ? nav.getAutoplayPolicy("audiocontext")
      : null;
  } catch {
    return null;
  }
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private duck: GainNode | null = null;
  private duckUntil = 0;
  private duckLevel = 1;
  private sfxBus: GainNode | null = null;
  private rewardBus: GainNode | null = null;
  private readonly rewardDuck = new RewardDuck();
  private lowpass: BiquadFilterNode | null = null;
  private readonly entries = new Map<string, AudioEntry>();
  private readonly buffers = new Map<string, Array<AudioBuffer>>();
  private readonly loading = new Map<string, Promise<Array<AudioBuffer>>>();
  private readonly lastPlayed = new Map<string, number>();
  private readonly voices = new Map<string, Array<Voice>>();
  private readonly loops = new Map<string, Voice>();
  private musicKey = "";
  private musicVoice: Voice | null = null;
  private musicVolume = 0.7;
  private sfxVolume = 0.85;
  private lowpassOn = false;
  private unlocked = false;
  private hidden = false;
  private probe: HTMLAudioElement | null = null;
  private decoder: BaseAudioContext | null = null;
  private wantMusic = "";
  private musicFade = 1.2;
  private musicGen = 0;

  setEntries(entries: Array<AudioEntry>): void {
    for (const e of entries) {
      this.entries.set(e.key, e);
    }
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get keyCount(): number {
    return this.entries.size;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    const Ctor = window.AudioContext;
    if (typeof Ctor !== "function") {
      return null;
    }
    const ctx = new Ctor({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = MASTER_GAIN;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = "lowpass";
    this.lowpass.frequency.value = 20_000;
    this.lowpass.Q.value = 0.8;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVolume;
    this.duck = ctx.createGain();
    this.musicBus.connect(this.duck);
    this.duck.connect(this.lowpass);
    this.lowpass.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVolume;
    this.sfxBus.connect(this.master);
    this.rewardBus = ctx.createGain();
    this.rewardBus.connect(this.sfxBus);
    ctx.addEventListener("statechange", () => {
      if (ctx.state !== "running" && this.unlocked && !this.hidden) {
        void this.resume();
      }
    });
    return ctx;
  }

  install(): void {
    const unlock = () => {
      void this.unlock();
    };
    for (const type of ["pointerdown", "pointerup", "touchend", "keydown", "mousedown"]) {
      window.addEventListener(type, unlock, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", () => {
      this.hidden = document.visibilityState === "hidden";
      if (this.hidden) {
        void this.ctx?.suspend();
      } else if (this.unlocked) {
        void this.resume();
      }
    });
    window.addEventListener("pageshow", () => {
      if (this.unlocked) {
        void this.resume();
      }
    });
    window.addEventListener("focus", () => {
      if (this.unlocked && !this.hidden) {
        void this.resume();
      }
    });
  }

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    if (!this.unlocked) {
      const buf = ctx.createBuffer(1, 1, 22_050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    }
    await this.resume();
    this.markUnlocked(ctx);
  }

  async probeAutoplay(waitMs = 250): Promise<boolean> {
    if (this.unlocked) {
      return true;
    }
    const policy = autoplayPolicy();
    if (policy === "disallowed" || policy === "allowed-muted") {
      return false;
    }
    const ctx = this.ensureContext();
    if (!ctx || this.hidden) {
      return false;
    }
    if (ctx.state !== "running") {
      await Promise.race([
        ctx.resume().catch(() => undefined),
        new Promise<void>((r) => {
          window.setTimeout(r, waitMs);
        }),
      ]);
    }
    this.markUnlocked(ctx);
    return this.unlocked;
  }

  private markUnlocked(ctx: AudioContext): void {
    if (ctx.state !== "running" || this.unlocked) {
      return;
    }
    this.unlocked = true;
    if (this.wantMusic && !this.musicVoice) {
      this.musicKey = "";
      this.music(this.wantMusic, this.musicFade);
    }
  }

  private async resume(): Promise<void> {
    if (!this.ctx || this.hidden) {
      return;
    }
    try {
      await this.ctx.resume();
    } catch {
      return;
    }
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = music;
    this.sfxVolume = sfx;
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    this.musicBus?.gain.setTargetAtTime(music, ctx.currentTime, 0.05);
    this.sfxBus?.gain.setTargetAtTime(sfx, ctx.currentTime, 0.05);
  }

  setLowpass(on: boolean, frequency = 520): void {
    if (this.lowpassOn === on) {
      return;
    }
    this.lowpassOn = on;
    const ctx = this.ctx;
    if (!ctx || !this.lowpass) {
      return;
    }
    const f = this.lowpass.frequency;
    f.cancelScheduledValues(ctx.currentTime);
    f.setValueAtTime(f.value, ctx.currentTime);
    f.exponentialRampToValueAtTime(on ? frequency : 20_000, ctx.currentTime + (on ? 0.35 : 0.5));
  }

  preload(keys?: Array<string>): Promise<void> {
    const list: Array<Promise<Array<AudioBuffer>>> = [];
    for (const key of keys ?? [...this.entries.keys()]) {
      const e = this.entries.get(key);
      if (e && (keys || e.type === "sfx")) {
        list.push(this.load(key));
      }
    }
    return Promise.all(list).then(() => undefined);
  }

  buffer(key: string, index = 0): AudioBuffer | undefined {
    return this.buffers.get(key)?.[index];
  }

  variantCount(key: string): number {
    return this.buffers.get(key)?.length ?? 0;
  }

  get context(): AudioContext | null {
    return this.ctx;
  }

  private orderedFiles(files: Array<string>): Array<string> {
    if (!this.probe) {
      this.probe = document.createElement("audio");
    }
    const probe = this.probe;
    const rank = (f: string): number => {
      const mime = MIME.get(f.split(".").pop()?.toLowerCase() ?? "");
      if (!mime) {
        return 1;
      }
      const v = probe.canPlayType(mime);
      return v === "probably" ? 0 : v === "maybe" ? 1 : 2;
    };
    const ranked: Array<{ f: string; i: number; r: number }> = [];
    for (const [i, f] of files.entries()) {
      const r = rank(f);
      if (r < 2) {
        ranked.push({ f, i, r });
      }
    }
    ranked.sort((a, b) => a.r - b.r || a.i - b.i);
    return ranked.map((x) => x.f);
  }

  private decodeContext(): BaseAudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (this.decoder) {
      return this.decoder;
    }
    const Offline = window.OfflineAudioContext;
    if (typeof Offline !== "function") {
      return this.ensureContext();
    }
    this.decoder = new Offline(2, 1, DECODE_RATE);
    return this.decoder;
  }

  private load(key: string): Promise<Array<AudioBuffer>> {
    const cached = this.buffers.get(key);
    if (cached) {
      return Promise.resolve(cached);
    }
    const inflight = this.loading.get(key);
    if (inflight) {
      return inflight;
    }
    const e = this.entries.get(key);
    const ctx = this.decodeContext();
    if (!e || !ctx) {
      return Promise.resolve([]);
    }
    const formats = this.orderedFiles(e.files);
    if (formats.length === 0) {
      return Promise.resolve([]);
    }
    const variant = async (index: number): Promise<AudioBuffer | null> => {
      for (const file of formats) {
        const name = e.variants > 1 ? variantFile(file, index + 1) : file;
        const buffer = await this.decode(ctx, AUDIO_BASE + name);
        if (buffer) {
          return buffer;
        }
      }
      return null;
    };
    const task = Promise.all(Array.from({ length: e.variants }, (_, i) => variant(i))).then(
      (list) => {
        const ok = list.filter((b): b is AudioBuffer => b !== null);
        this.buffers.set(key, ok);
        this.loading.delete(key);
        return ok;
      },
    );
    this.loading.set(key, task);
    return task;
  }

  private async decode(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        return null;
      }
      const type = res.headers.get("content-type") ?? "";
      if (type.includes("text/html")) {
        return null;
      }
      const data = await res.arrayBuffer();
      return await ctx.decodeAudioData(data);
    } catch {
      return null;
    }
  }

  play(key: string, options: PlayOptions = {}): PlayHandle | null {
    const e = this.entries.get(key);
    const ctx = this.ctx;
    if (!e || !ctx || !this.sfxBus || ctx.state !== "running") {
      return null;
    }
    const list = this.buffers.get(key);
    if (!list) {
      void this.load(key);
      return null;
    }
    if (list.length === 0) {
      return null;
    }
    const now = ctx.currentTime;
    const last = this.lastPlayed.get(key) ?? -1;
    if (now - last < 0.025) {
      return null;
    }
    this.lastPlayed.set(key, now);
    const active = (this.voices.get(key) ?? []).filter((v) => v.src.buffer !== null);
    if (active.length >= 6) {
      const old = active.shift();
      try {
        old?.src.stop();
      } catch {
        // already stopped
      }
      if (old) {
        this.release(old, now);
      }
    }
    const buffer =
      list[
        options.variant === undefined
          ? Math.floor(Math.random() * list.length)
          : Math.max(0, Math.min(list.length - 1, options.variant))
      ];
    if (!buffer) {
      return null;
    }
    const role = mixRole(key);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const jitter = role?.role === "warning" ? 0 : (options.jitter ?? 0.04);
    const rate = Math.min(MAX_RATE.get(key) ?? Infinity, options.rate ?? 1);
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const gain = ctx.createGain();
    gain.gain.value = e.volume * (options.volume ?? 1);
    if (yieldsTo(key).some((k) => (this.voices.get(k) ?? []).some((v) => v.src.buffer !== null))) {
      gain.gain.value *= dbGain(YIELD_DB);
    }
    for (const k of yieldersTo(key)) {
      for (const v of (this.voices.get(k) ?? []).filter((w) => w.src.buffer !== null)) {
        v.gain.gain.setTargetAtTime(v.gain.gain.value * dbGain(YIELD_DB), now, 0.005);
      }
    }
    let node: AudioNode = gain;
    if (options.pan !== undefined && typeof ctx.createStereoPanner === "function") {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, options.pan));
      gain.connect(pan);
      node = pan;
    }
    src.connect(gain);
    node.connect(role?.role === "reward" && this.rewardBus ? this.rewardBus : this.sfxBus);
    const voice: Voice = { src, gain };
    active.push(voice);
    this.voices.set(key, active);
    src.addEventListener("ended", () => {
      const arr = this.voices.get(key);
      if (arr) {
        const idx = arr.indexOf(voice);
        if (idx >= 0) {
          arr.splice(idx, 1);
        }
      }
      src.disconnect();
      gain.disconnect();
    });
    let live = true;
    src.addEventListener("ended", () => {
      live = false;
    });
    const speed = src.playbackRate.value;
    const { delay, offset } = clipWindow(buffer.duration, speed, options.endIn);
    const lead = role?.role === "warning" ? Math.max(delay, DUCK.onset) : delay;
    const skip = options.endIn === undefined ? offset : offset + (lead - delay) * speed;
    const from = Math.min(skip, buffer.duration);
    const start = now + lead;
    src.start(start, from);
    const end = start + (buffer.duration - from) / speed;
    if (role?.role === "reward" && this.rewardDuck.reward(start, end, now)) {
      this.applyDuck(now);
    } else if (role?.role === "warning") {
      voice.owner = this.rewardDuck.warn(start, end, now, role.depthDb);
      this.applyDuck(now);
    }
    return {
      stop: () => {
        if (!live) {
          return;
        }
        live = false;
        const t = ctx.currentTime;
        gain.gain.setTargetAtTime(0, t, 0.006);
        try {
          src.stop(t + 0.03);
        } catch {
          // already stopped
        }
        this.release(voice, t);
      },
    };
  }

  private release(voice: Voice, now: number): void {
    if (voice.owner === undefined) {
      return;
    }
    this.rewardDuck.cancel(voice.owner, now);
    voice.owner = undefined;
    this.applyDuck(now);
  }

  private applyDuck(now: number): void {
    const g = this.rewardBus?.gain;
    if (!g) {
      return;
    }
    const [first, ...rest] = this.rewardDuck.schedule(now);
    g.cancelScheduledValues(now);
    g.setValueAtTime(first?.g ?? 1, now);
    for (const p of rest) {
      g.linearRampToValueAtTime(p.g, p.t);
    }
  }

  playLadder(key: string, step: number, options: PlayOptions = {}): void {
    this.play(key, {
      ...options,
      rate: (options.rate ?? 1) * ladderRate(step),
      jitter: 0.005,
    });
  }

  dipMusic(depth: number, hold: number, release = 0.35): void {
    const ctx = this.ctx;
    const g = this.duck?.gain;
    if (!ctx || !g || depth <= 0) {
      return;
    }
    const now = ctx.currentTime;
    const level = 1 - Math.min(0.9, depth);
    const active = now < this.duckUntil;
    if (active && level >= this.duckLevel) {
      if (now + hold <= this.duckUntil) {
        return;
      }
    } else {
      this.duckLevel = level;
    }
    this.duckUntil = Math.max(active ? this.duckUntil : 0, now + hold);
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(this.duckLevel, now, 0.015);
    g.setTargetAtTime(1, this.duckUntil, release / 3);
  }

  setLoop(key: string, volume: number): void {
    const e = this.entries.get(key);
    const ctx = this.ctx;
    if (!e || !ctx || !this.sfxBus) {
      return;
    }
    const existing = this.loops.get(key);
    if (volume <= 0.001) {
      if (existing) {
        existing.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      }
      return;
    }
    if (existing) {
      existing.gain.gain.setTargetAtTime(volume * e.volume, ctx.currentTime, 0.15);
      return;
    }
    const list = this.buffers.get(key);
    if (!list) {
      void this.load(key);
      return;
    }
    const buffer = list[0];
    if (!buffer || ctx.state !== "running") {
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(volume * e.volume, ctx.currentTime, 0.2);
    src.connect(gain);
    gain.connect(this.sfxBus);
    src.start();
    this.loops.set(key, { src, gain });
  }

  stopLoops(): void {
    const ctx = this.ctx;
    for (const [key, v] of this.loops) {
      if (ctx) {
        v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      }
      const src = v.src;
      window.setTimeout(() => {
        try {
          src.stop();
        } catch {
          // already stopped
        }
      }, 600);
      this.loops.delete(key);
    }
  }

  music(key: string, fade = 1.2): void {
    this.wantMusic = key;
    this.musicFade = fade;
    if (!this.unlocked) {
      if (key) {
        void this.load(key);
      }
      return;
    }
    if (key === this.musicKey) {
      return;
    }
    this.musicKey = key;
    const gen = ++this.musicGen;
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) {
      return;
    }
    const old = this.musicVoice;
    this.musicVoice = null;
    if (old) {
      old.gain.gain.cancelScheduledValues(ctx.currentTime);
      old.gain.gain.setValueAtTime(old.gain.gain.value, ctx.currentTime);
      old.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
      const src = old.src;
      window.setTimeout(
        () => {
          try {
            src.stop();
          } catch {
            // already stopped
          }
        },
        fade * 1000 + 100,
      );
    }
    const e = this.entries.get(key);
    if (!e) {
      return;
    }
    void this.load(key).then((list) => {
      const buffer = list[0];
      if (!buffer || gen !== this.musicGen || !this.musicBus || !this.ctx) {
        return;
      }
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = e.loop;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, c.currentTime);
      gain.gain.linearRampToValueAtTime(e.volume, c.currentTime + fade);
      src.connect(gain);
      gain.connect(this.musicBus);
      src.start();
      this.musicVoice = { src, gain };
      this.evictMusic(key);
    });
  }

  sting(key: string): void {
    this.music("", 0.25);
    const e = this.entries.get(key);
    if (!e) {
      return;
    }
    if (e.type !== "music") {
      this.play(key);
      return;
    }
    void this.load(key).then((list) => {
      const buffer = list[0];
      const c = this.ctx;
      if (!buffer || !c || !this.musicBus || c.state !== "running") {
        return;
      }
      const src = c.createBufferSource();
      src.buffer = buffer;
      const gain = c.createGain();
      gain.gain.value = e.volume;
      src.connect(gain);
      gain.connect(this.musicBus);
      src.start();
    });
  }

  get currentMusic(): string {
    return this.musicKey;
  }

  private evictMusic(keep: string): void {
    for (const [key, e] of this.entries) {
      if (e.type === "music" && e.loop && key !== keep && this.buffers.has(key)) {
        this.buffers.delete(key);
      }
    }
  }
}
