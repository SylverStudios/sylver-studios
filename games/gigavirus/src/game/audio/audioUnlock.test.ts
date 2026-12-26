import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AudioEntry } from "../assets/manifest.ts";
import { AudioManager } from "./audio.ts";

class Param {
  value = 1;
  setTargetAtTime(): void {}
  setValueAtTime(): void {}
  cancelScheduledValues(): void {}
  linearRampToValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
}

class Node {
  connect(): void {}
  disconnect(): void {}
}

class Gain extends Node {
  readonly gain = new Param();
}

interface Buffer {
  duration: number;
  key: string;
}

class Source extends Node {
  buffer: Buffer | null = null;
  loop = false;
  readonly playbackRate = new Param();
  start(): void {
    started.push(this);
  }
  stop(): void {}
  addEventListener(): void {}
}

const started: Array<Source> = [];
const contexts: Array<Context> = [];
let initialState = "running";
let resumable = true;

class Context {
  state = initialState;
  currentTime = 1;
  readonly destination = new Node();
  constructor() {
    contexts.push(this);
  }
  createGain(): Gain {
    return new Gain();
  }
  createBiquadFilter(): Node & { type: string; frequency: Param; Q: Param } {
    return Object.assign(new Node(), { type: "", frequency: new Param(), Q: new Param() });
  }
  createDynamicsCompressor(): Node &
    Record<"threshold" | "knee" | "ratio" | "attack" | "release", Param> {
    return Object.assign(new Node(), {
      threshold: new Param(),
      knee: new Param(),
      ratio: new Param(),
      attack: new Param(),
      release: new Param(),
    });
  }
  createBufferSource(): Source {
    return new Source();
  }
  createBuffer(): Buffer {
    return { duration: 0, key: "" };
  }
  decodeAudioData(data: ArrayBuffer & { key?: string }): Promise<Buffer> {
    return Promise.resolve({ duration: 60, key: data.key ?? "" });
  }
  resume(): Promise<void> {
    if (!resumable) {
      return new Promise(() => {});
    }
    this.state = "running";
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    return Promise.resolve();
  }
  addEventListener(): void {}
}

function music(key: string): AudioEntry {
  return { key, files: [`${key}.ogg`], type: "music", volume: 1, variants: 1, loop: true };
}

function manager(): AudioManager {
  const audio = new AudioManager();
  audio.setEntries([music("music.title"), music("music.stage1")]);
  return audio;
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    await new Promise<void>((r) => {
      setTimeout(r, 0);
    });
  }
};

const musicStarts = (key?: string): number =>
  started.filter((s) => s.loop && (s.buffer?.duration ?? 0) > 20 && (!key || s.buffer?.key === key))
    .length;

describe("music start and the first-input gate", () => {
  let policy: string | null = null;
  beforeEach(() => {
    started.length = 0;
    contexts.length = 0;
    initialState = "running";
    resumable = true;
    policy = null;
    vi.stubGlobal("window", {
      AudioContext: Context,
      setTimeout: (fn: () => void, ms = 0) => setTimeout(fn, Math.min(ms, 5)),
    });
    vi.stubGlobal("navigator", {
      getAutoplayPolicy: () => policy,
    });
    vi.stubGlobal("document", { createElement: () => ({ canPlayType: () => "probably" }) });
    vi.stubGlobal("fetch", (url: string) =>
      Promise.resolve({
        ok: true,
        headers: { get: () => "audio/ogg" },
        arrayBuffer: () =>
          Promise.resolve(
            Object.assign(new ArrayBuffer(8), { key: url.replaceAll(/^.*\/|\.ogg$/g, "") }),
          ),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("waits for the unlock, then starts the wanted track exactly once", async () => {
    const audio = manager();
    audio.music("music.title", 0.1);
    await flush();
    expect(musicStarts()).toBe(0);
    await audio.unlock();
    audio.music("music.title", 0.1);
    await audio.unlock();
    await flush();
    expect(musicStarts("music.title")).toBe(1);
  });

  it("never starts a track twice when it is asked for again while it loads", async () => {
    const audio = manager();
    await audio.unlock();
    audio.music("music.title", 0.1);
    audio.music("music.stage1", 0.1);
    audio.music("music.title", 0.1);
    await flush();
    expect(musicStarts("music.title")).toBe(1);
    expect(musicStarts("music.stage1")).toBe(0);
  });

  it("skips the gate when the browser already lets the page play audio", async () => {
    const audio = manager();
    audio.music("music.title", 0.1);
    expect(await audio.probeAutoplay(5)).toBe(true);
    expect(audio.isUnlocked).toBe(true);
    await flush();
    expect(musicStarts("music.title")).toBe(1);
  });

  it("keeps the gate when the context stays suspended", async () => {
    initialState = "suspended";
    resumable = false;
    const audio = manager();
    audio.music("music.title", 0.1);
    expect(await audio.probeAutoplay(5)).toBe(false);
    expect(audio.isUnlocked).toBe(false);
    await flush();
    expect(musicStarts()).toBe(0);
  });

  it("does not create a context when the browser reports autoplay is disallowed", async () => {
    policy = "disallowed";
    const audio = manager();
    expect(await audio.probeAutoplay(5)).toBe(false);
    expect(contexts.length).toBe(0);
  });
});
