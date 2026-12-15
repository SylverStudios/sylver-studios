import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AudioEntry } from "../assets/manifest.ts";
import { AudioManager, clipWindow, ladderRate } from "./audio.ts";

describe("clip alignment", () => {
  it("plays from the top with no target end", () => {
    expect(clipWindow(1, 1)).toEqual({ delay: 0, offset: 0 });
  });

  it("starts a 1.00 s clip on time for a 1.0 s charge so it ends at the zap", () => {
    expect(clipWindow(1, 1, 1)).toEqual({ delay: 0, offset: 0 });
  });

  it("delays the clip for a longer charge instead of slowing it", () => {
    const w = clipWindow(1, 1, 1.3);
    expect(w.delay).toBeCloseTo(0.3, 9);
    expect(w.offset).toBe(0);
  });

  it("skips into the clip when the charge has less time left than the clip", () => {
    const w = clipWindow(1, 1, 0.75);
    expect(w.delay).toBe(0);
    expect(w.offset).toBeCloseTo(0.25, 9);
  });

  it("measures the lead in buffer time at other rates", () => {
    const w = clipWindow(1, 2, 0.25);
    expect(w.delay).toBe(0);
    expect(w.offset).toBeCloseTo(0.5, 9);
  });
});

interface ParamCall {
  kind: string;
  value: number;
  time: number;
}

class FakeParam {
  value: number;
  calls: Array<ParamCall> = [];
  constructor(value: number) {
    this.value = value;
  }
  setTargetAtTime(value: number, time: number): void {
    this.calls.push({ kind: "target", value, time });
  }
  setValueAtTime(value: number, time: number): void {
    this.calls.push({ kind: "set", value, time });
  }
  cancelScheduledValues(time: number): void {
    this.calls.push({ kind: "cancel", value: 0, time });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.calls.push({ kind: "linear", value, time });
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.calls.push({ kind: "exp", value, time });
  }
}

interface FakeBuffer {
  duration: number;
}

class FakeNode {
  readonly kind: string;
  readonly outputs: Array<FakeNode> = [];
  constructor(kind: string) {
    this.kind = kind;
  }
  connect(node: FakeNode): void {
    this.outputs.push(node);
  }
  disconnect(): void {
    this.outputs.length = 0;
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
  constructor() {
    super("gain");
  }
}

class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
  constructor() {
    super("compressor");
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  readonly playbackRate = new FakeParam(1);
  constructor() {
    super("source");
  }
  start(): void {
    started.push(this);
  }
  stop(): void {
    this.buffer = null;
  }
  addEventListener(): void {
    return undefined;
  }
}

const started: Array<FakeSource> = [];
const contexts: Array<FakeContext> = [];

class FakeContext {
  state = "running";
  currentTime = 10;
  readonly destination = new FakeNode("destination");
  readonly made: Array<FakeNode> = [];
  constructor() {
    contexts.push(this);
  }
  private keep<T extends FakeNode>(n: T): T {
    this.made.push(n);
    return n;
  }
  createGain(): FakeGain {
    return this.keep(new FakeGain());
  }
  createBiquadFilter(): FakeNode & { type: string; frequency: FakeParam; Q: FakeParam } {
    return this.keep(
      Object.assign(new FakeNode("filter"), {
        type: "",
        frequency: new FakeParam(350),
        Q: new FakeParam(1),
      }),
    );
  }
  createDynamicsCompressor(): FakeCompressor {
    return this.keep(new FakeCompressor());
  }
  createBufferSource(): FakeSource {
    return new FakeSource();
  }
  createBuffer(): FakeBuffer {
    return { duration: 0 };
  }
  decodeAudioData(): Promise<FakeBuffer> {
    return Promise.resolve({ duration: 1 });
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    return Promise.resolve();
  }
  addEventListener(): void {
    return undefined;
  }
}

function entry(key: string, type: "sfx" | "music", loop = false): AudioEntry {
  return { key, files: [`${key}.ogg`], type, volume: 1, variants: 1, loop };
}

async function unlocked(): Promise<{ audio: AudioManager; ctx: FakeContext }> {
  const audio = new AudioManager();
  audio.setEntries([
    entry("sfx.dna.tick", "sfx"),
    entry("sfx.eat", "sfx"),
    entry("music.title", "music", true),
    entry("music.stage1", "music", true),
    entry("music.defeat", "music"),
    entry("music.victory", "music"),
  ]);
  await audio.unlock();
  const ctx = contexts.at(-1)!;
  return { audio, ctx };
}

const flush = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

describe("audio mix", () => {
  beforeEach(() => {
    started.length = 0;
    contexts.length = 0;
    vi.stubGlobal("window", {
      AudioContext: FakeContext,
      setTimeout: (fn: () => void) => setTimeout(fn, 0),
    });
    vi.stubGlobal("document", { createElement: () => ({ canPlayType: () => "probably" }) });
    vi.stubGlobal("fetch", () =>
      Promise.resolve({
        ok: true,
        headers: { get: () => "audio/ogg" },
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("caps the eat ladder at +19 semitones", () => {
    expect(ladderRate(0)).toBe(1);
    expect(ladderRate(8)).toBeCloseTo(Math.pow(2, 19 / 12), 6);
    for (let step = 0; step <= 30; step++) {
      expect(ladderRate(step)).toBeLessThanOrEqual(Math.pow(2, 19 / 12) + 1e-9);
      expect(ladderRate(step + 1)).toBeGreaterThanOrEqual(ladderRate(step));
    }
  });

  it("routes the master through headroom and a limiter", async () => {
    const { ctx } = await unlocked();
    const limiter = findInto(ctx);
    const c = isCompressor(limiter) ? limiter : undefined;
    expect(c?.threshold.value).toBeLessThanOrEqual(-1);
    expect(c?.ratio.value).toBeGreaterThanOrEqual(20);
    expect(masterOf(ctx)?.gain.value).toBeLessThan(1);
  });

  it("caps the dna.tick pitch-up", async () => {
    const { audio } = await unlocked();
    await audio.preload(["sfx.dna.tick", "sfx.eat"]);
    audio.play("sfx.dna.tick", { rate: 2.2, jitter: 0 });
    audio.play("sfx.eat", { rate: 2.2, jitter: 0 });
    const [tick, eat] = started.slice(-2);
    expect(tick?.playbackRate.value).toBeCloseTo(Math.pow(2, 5 / 12), 6);
    expect(eat?.playbackRate.value).toBeCloseTo(2.2, 6);
  });

  it("keeps preloaded stings when the stage music evicts old loops", async () => {
    const { audio } = await unlocked();
    audio.music("music.title", 0.1);
    await flush();
    await audio.preload(["music.victory", "music.defeat"]);
    audio.music("music.stage1", 0.1);
    await flush();
    await flush();
    expect(audio.buffer("music.stage1")).toBeDefined();
    expect(audio.buffer("music.title")).toBeUndefined();
    expect(audio.buffer("music.defeat")).toBeDefined();
    expect(audio.buffer("music.victory")).toBeDefined();
  });

  it("dips the music briefly and brings it back", async () => {
    const { audio, ctx } = await unlocked();
    audio.dipMusic(0.5, 0.45);
    const duck = duckOf(ctx);
    const targets = duck?.gain.calls.filter((c) => c.kind === "target") ?? [];
    expect(targets[0]).toMatchObject({ value: 0.5, time: 10 });
    expect(targets.at(-1)).toMatchObject({ value: 1 });
    expect(targets.at(-1)?.time).toBeCloseTo(10.45, 6);
    audio.dipMusic(0.2, 0.1);
    const after = duck?.gain.calls.filter((c) => c.kind === "target") ?? [];
    expect(after.length).toBe(targets.length);
  });
});

function findInto(ctx: FakeContext): FakeNode | undefined {
  return ctx.made.find((n) => n.outputs.includes(ctx.destination) && n.kind !== "source");
}

function isCompressor(n: FakeNode | undefined): n is FakeCompressor {
  return n?.kind === "compressor";
}

function isGain(n: FakeNode): n is FakeGain {
  return n.kind === "gain";
}

function masterOf(ctx: FakeContext): FakeGain | undefined {
  const limiter = findInto(ctx);
  return ctx.made.find(
    (n): n is FakeGain => isGain(n) && limiter !== undefined && n.outputs.includes(limiter),
  );
}

function duckOf(ctx: FakeContext): FakeGain | undefined {
  return ctx.made.find(
    (n): n is FakeGain => isGain(n) && n.outputs.some((o) => o.kind === "filter"),
  );
}
