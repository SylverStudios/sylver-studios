import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AudioEntry } from "../assets/manifest.ts";
import { AudioManager, clipWindow, ladderRate } from "./audio.ts";
import { DUCK, dbGain } from "./duck.ts";
import { YIELD_DB, mixRole } from "./mixRoles.ts";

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
  when = 0;
  offset = 0;
  readonly playbackRate = new FakeParam(1);
  constructor() {
    super("source");
  }
  start(when = 0, offset = 0): void {
    this.when = when;
    this.offset = offset;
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

async function mixed(): Promise<{ audio: AudioManager; ctx: FakeContext }> {
  const audio = new AudioManager();
  audio.setEntries([
    entry("sfx.eat", "sfx"),
    entry("sfx.frenzy.30", "sfx"),
    entry("sfx.bacillus.coil", "sfx"),
    entry("sfx.macrophage.jaw.charge", "sfx"),
    entry("sfx.hit", "sfx"),
    entry("music.stage1", "music", true),
  ]);
  await audio.unlock();
  await audio.preload();
  return { audio, ctx: contexts.at(-1)! };
}

function sfxBusOf(ctx: FakeContext): FakeGain | undefined {
  const master = masterOf(ctx);
  return ctx.made.find(
    (n): n is FakeGain => isGain(n) && master !== undefined && n.outputs.includes(master),
  );
}

function rewardBusOf(ctx: FakeContext): FakeGain | undefined {
  const sfx = sfxBusOf(ctx);
  return ctx.made.find(
    (n): n is FakeGain => isGain(n) && sfx !== undefined && n.outputs.includes(sfx),
  );
}

function busOf(source: FakeSource | undefined): FakeNode | undefined {
  return source?.outputs[0]?.outputs[0];
}

function scheduled(bus: FakeGain | undefined, from = 0): Array<ParamCall> {
  return bus?.gain.calls.slice(from) ?? [];
}

function depthOf(key: string): number {
  const role = mixRole(key);
  return (role?.role === "warning" ? role.depthDb : undefined) ?? DUCK.stackedDb;
}

describe("reward bus under warnings", () => {
  const STACKED = dbGain(depthOf("sfx.bacillus.coil"));
  const LONE = dbGain(Math.max(DUCK.holdDb, depthOf("sfx.bacillus.coil") - DUCK.loneGapDb));
  const HOLD = dbGain(DUCK.holdDb);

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

  it("routes every reward voice through one reward bus and leaves warnings and damage on the sfx bus", async () => {
    const { audio, ctx } = await mixed();
    const reward = rewardBusOf(ctx);
    const sfx = sfxBusOf(ctx);
    expect(reward).toBeDefined();
    expect(reward).not.toBe(sfx);
    audio.play("sfx.eat");
    audio.play("sfx.frenzy.30");
    audio.play("sfx.bacillus.coil");
    audio.play("sfx.hit");
    const [eat, frenzy, coil, hit] = started.slice(-4);
    expect(busOf(eat)).toBe(reward);
    expect(busOf(frenzy)).toBe(reward);
    expect(busOf(coil)).toBe(sfx);
    expect(busOf(hit)).toBe(sfx);
  });

  it("lands the 5 ms ramp on the warning's first sample, holds through release + 120 ms, eases back over 80 ms", async () => {
    const { audio, ctx } = await mixed();
    audio.play("sfx.bacillus.coil", { jitter: 0.3 });
    const coil = started.at(-1);
    expect(coil?.playbackRate.value).toBe(1);
    expect(coil?.when).toBeCloseTo(10 + DUCK.onset, 9);
    const end = 10 + DUCK.onset + 1;
    const calls = scheduled(rewardBusOf(ctx));
    expect(calls[0]).toMatchObject({ kind: "cancel", time: 10 });
    expect(calls[1]).toMatchObject({ kind: "set", value: 1, time: 10 });
    expect(calls[2]?.kind).toBe("linear");
    expect(calls[2]?.value).toBeCloseTo(LONE, 9);
    expect(calls[2]?.time).toBeCloseTo(coil?.when ?? 0, 9);
    expect(calls.at(-2)?.value).toBeCloseTo(HOLD, 9);
    expect(calls.at(-2)?.time).toBeCloseTo(end + DUCK.hold, 9);
    expect(calls.at(-1)).toMatchObject({ kind: "linear", value: 1 });
    expect(calls.at(-1)?.time).toBeCloseTo(end + DUCK.hold + DUCK.ease, 9);
  });

  it("keeps a timed warning ending on its target and leaves rewards on time", async () => {
    const { audio } = await mixed();
    audio.play("sfx.bacillus.coil", { endIn: 0.75 });
    const coil = started.at(-1);
    expect(coil?.when).toBeCloseTo(10 + DUCK.onset, 9);
    expect((coil?.when ?? 0) + 1 - (coil?.offset ?? 0)).toBeCloseTo(10.75, 9);
    audio.play("sfx.macrophage.jaw.charge", { endIn: 1.3 });
    const jaw = started.at(-1);
    expect(jaw?.when).toBeCloseTo(10.3, 9);
    expect(jaw?.offset).toBe(0);
    audio.play("sfx.eat");
    expect(started.at(-1)?.when).toBe(10);
  });

  it("ducks reward voices that start mid-duck and deepens when they stack", async () => {
    const { audio, ctx } = await mixed();
    const bus = rewardBusOf(ctx);
    audio.play("sfx.bacillus.coil");
    ctx.currentTime = 10.1;
    const before = scheduled(bus).length;
    audio.play("sfx.eat");
    expect(scheduled(bus).length).toBe(before);
    audio.play("sfx.frenzy.30");
    const calls = scheduled(bus, before);
    expect(busOf(started.at(-2))).toBe(bus);
    expect(busOf(started.at(-1))).toBe(bus);
    expect(calls[0]).toMatchObject({ kind: "cancel", time: 10.1 });
    expect(calls[1]?.value).toBeCloseTo(LONE, 9);
    expect(calls[2]?.value).toBeCloseTo(STACKED, 9);
    expect(calls[2]?.time).toBeCloseTo(10.1 + DUCK.onset, 9);
    expect(calls[3]?.value).toBeCloseTo(STACKED, 9);
    expect(calls[3]?.time).toBeCloseTo(10 + DUCK.onset + DUCK.brief, 9);
    expect(calls[4]?.value).toBeCloseTo(HOLD, 9);
    expect(calls[4]?.time).toBeCloseTo(10 + DUCK.onset + DUCK.brief + DUCK.settle, 9);
  });

  it("lets a cancelled tell release only when no other tell owns the duck", async () => {
    const { audio, ctx } = await mixed();
    const bus = rewardBusOf(ctx);
    const coil = audio.play("sfx.bacillus.coil");
    ctx.currentTime = 10.2;
    const jaw = audio.play("sfx.macrophage.jaw.charge");
    const jawLone = dbGain(depthOf("sfx.macrophage.jaw.charge") - DUCK.loneGapDb);
    let calls = scheduled(bus, scheduled(bus).length - 6);
    expect(calls.some((c) => Math.abs(c.value - jawLone) < 1e-9)).toBe(true);
    ctx.currentTime = 10.3;
    let from = scheduled(bus).length;
    coil?.stop();
    calls = scheduled(bus, from);
    const early = calls.filter((c) => c.kind === "linear" && c.time < 11.2 + DUCK.hold);
    expect(early.every((c) => c.value < 1)).toBe(true);
    expect(calls.at(-1)?.time).toBeCloseTo(11.2 + DUCK.onset + DUCK.hold + DUCK.ease, 9);
    ctx.currentTime = 10.5;
    from = scheduled(bus).length;
    jaw?.stop();
    calls = scheduled(bus, from);
    expect(calls[0]).toMatchObject({ kind: "cancel", time: 10.5 });
    expect(calls.at(-1)).toMatchObject({ kind: "linear", value: 1 });
    expect(calls.at(-1)?.time).toBeCloseTo(10.5 + DUCK.ease, 9);
    expect(calls).toHaveLength(3);
  });

  it("never ducks damage cues or the sfx bus, and the music dip still works", async () => {
    const { audio, ctx } = await mixed();
    audio.play("sfx.eat");
    audio.play("sfx.frenzy.30");
    audio.play("sfx.bacillus.coil");
    audio.play("sfx.hit");
    const hit = started.at(-1);
    expect(busOf(hit)).toBe(sfxBusOf(ctx));
    const hitGain = hit?.outputs[0];
    expect(hitGain && isGain(hitGain) ? hitGain.gain.value : 0).toBe(1);
    expect(hitGain && isGain(hitGain) ? hitGain.gain.calls : []).toEqual([]);
    expect(sfxBusOf(ctx)?.gain.calls).toEqual([]);
    audio.dipMusic(0.5, 0.45);
    const targets = duckOf(ctx)?.gain.calls.filter((c) => c.kind === "target") ?? [];
    expect(targets[0]).toMatchObject({ value: 0.5, time: 10 });
    expect(targets.at(-1)).toMatchObject({ value: 1 });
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

async function cues(): Promise<{ audio: AudioManager; ctx: FakeContext }> {
  const audio = new AudioManager();
  audio.setEntries([
    entry("sfx.weave.step", "sfx"),
    entry("sfx.warden.lock", "sfx"),
    entry("sfx.eat", "sfx"),
  ]);
  await audio.unlock();
  await audio.preload();
  return { audio, ctx: contexts.at(-1)! };
}

function gainOf(source: FakeSource | undefined): FakeGain | undefined {
  const g = source?.outputs[0];
  return g && isGain(g) ? g : undefined;
}

describe("the Weave step under the Warden lock", () => {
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

  it("ducks a step that starts while the lock sounds, and only the step", async () => {
    const { audio } = await cues();
    audio.play("sfx.warden.lock");
    audio.play("sfx.weave.step");
    audio.play("sfx.eat");
    const [lock, step, eat] = started.slice(-3);
    expect(gainOf(lock)?.gain.value).toBe(1);
    expect(gainOf(step)?.gain.value).toBeCloseTo(dbGain(YIELD_DB), 9);
    expect(gainOf(eat)?.gain.value).toBe(1);
    expect(mixRole("sfx.warden.lock")).toBeUndefined();
  });

  it("ducks a sounding step when the lock starts over it, and leaves a lone step alone", async () => {
    const { audio, ctx } = await cues();
    audio.play("sfx.weave.step");
    const step = started.at(-1);
    expect(gainOf(step)?.gain.value).toBe(1);
    expect(gainOf(step)?.gain.calls).toEqual([]);
    audio.play("sfx.warden.lock");
    expect(gainOf(step)?.gain.calls).toEqual([
      { kind: "target", value: dbGain(YIELD_DB), time: ctx.currentTime },
    ]);
  });
});
