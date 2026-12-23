import type {
  CoreEvent,
  KitId,
  Mode,
  Percussion,
  PercussionOptions,
  PumpWindow,
} from "../contract.ts";

/** Placeholder sound, carried over from the rolling Tank Study until the percussion kit lands. */
const CHORDS = [
  [45, 48, 52],
  [41, 45, 48],
  [43, 47, 50],
  [40, 43, 47],
];
const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function createPercussion({
  context,
  destination,
  kit,
  bpm,
}: PercussionOptions): Percussion {
  const beatSeconds = 60 / bpm;
  const length = Math.floor(context.sampleRate * 1.2);
  const noise = context.createBuffer(1, length, context.sampleRate);
  const samples = noise.getChannelData(0);
  let seed = 1877;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    samples[i] = (seed / 4_294_967_296) * 2 - 1;
  }
  let bus = makeBus();
  let swell: GainNode | null = null;

  function makeBus() {
    const node = context.createGain();
    node.connect(destination);
    return node;
  }

  function tone(
    at: number,
    freq: number,
    seconds: number,
    level: number,
    {
      type = "sine",
      bend = 1.5,
      pan = 0,
    }: { type?: OscillatorType; bend?: number; pan?: number } = {},
  ) {
    const osc = context.createOscillator();
    const amp = context.createGain();
    const place = context.createStereoPanner();
    place.pan.value = pan;
    osc.type = type;
    osc.frequency.setValueAtTime(freq * bend, at);
    osc.frequency.exponentialRampToValueAtTime(freq, at + Math.min(0.06, seconds / 2));
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(level, at + 0.003);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(amp).connect(place).connect(bus);
    osc.start(at);
    osc.stop(at + seconds + 0.01);
  }

  function hiss(at: number, seconds: number, level: number, highpass: number) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const amp = context.createGain();
    source.buffer = noise;
    filter.type = "highpass";
    filter.frequency.value = highpass;
    amp.gain.setValueAtTime(level, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(amp).connect(bus);
    source.start(at, (at * 7) % 0.5);
    source.stop(at + seconds);
  }

  function rise(at: number, lands: number) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const amp = context.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(900, at);
    filter.frequency.exponentialRampToValueAtTime(6500, lands);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(0.13, lands);
    amp.gain.linearRampToValueAtTime(0.0001, lands + 0.02);
    source.connect(filter).connect(amp).connect(bus);
    source.start(at);
    source.stop(lands + 0.03);
    swell = amp;
  }

  function hand(id: KitId, key: "q" | "w", at: number, amount = 1) {
    const q = key === "q";
    const rim = id === "shield" && !q;
    const freq = rim ? 765 : id === "shield" ? 73 : q ? 55 : 91;
    const pan = q ? -0.35 : 0.35;
    tone(at, freq, rim ? 0.11 : 0.3, (rim ? 0.2 : 0.42) * amount, { pan });
    tone(at, freq * (rim ? 2.61 : 2.13), 0.06, 0.1 * amount, { type: "triangle", pan });
    hiss(at, rim ? 0.05 : 0.025, (rim ? 0.16 : 0.1) * amount, rim ? 2600 : 900);
  }

  function accent(at: number) {
    hiss(at, 0.5, 0.2, 3700);
    tone(at, 368, 0.14, 0.07, { type: "triangle" });
  }

  function backing(mode: Mode, eighth: number, bar: number, tier: number, at: number) {
    const chord = CHORDS[bar % 4];
    if (eighth === 0 || eighth === 3 || eighth === 5) {
      tone(at, pitch(chord[eighth === 5 ? 2 : 0] - 12), beatSeconds * 0.5, 0.12, {
        type: "triangle",
        bend: 1,
      });
    }
    if (tier > 0 && (eighth === 1 || eighth === 4 || eighth === 7)) {
      tone(
        at,
        pitch(chord[eighth === 1 ? 1 : eighth === 4 ? 2 : 0] + 12),
        beatSeconds * 0.6,
        0.035,
        {
          type: "triangle",
          bend: 1,
        },
      );
    }
    if (tier > 2 && eighth % 2 === 1) {
      tone(at, pitch(chord[(eighth >> 1) % 3] + 24), beatSeconds * 0.3, 0.022, { bend: 1 });
    }
    if (mode === "brace") {
      if (eighth % 4 === 0) {
        tone(at, 58, 0.23, 0.12);
        hiss(at, 0.075, 0.045, 3200);
      }
    } else if (mode === "attack") {
      hiss(at, eighth % 2 ? 0.085 : 0.034, eighth % 2 ? 0.07 : 0.045, 6300);
      if (eighth === 2 || eighth === 6) {
        hiss(at, 0.09, 0.05, 1800);
      }
    } else {
      hiss(at, eighth % 2 ? 0.17 : 0.052, 0.07, 5600);
      if (eighth === 0 || eighth === 5 || eighth === 7) {
        tone(at, eighth === 0 ? 64 : 103, 0.18, 0.115);
      }
    }
  }

  function pump({ from, to, when, view }: PumpWindow) {
    const inside = (beat: number) => beat >= from && beat < to;
    for (let half = Math.ceil(from * 2 - 1e-9); half / 2 < to; half++) {
      const beat = half / 2;
      const at = when(beat);
      if (beat < 0) {
        if (half % 2 === 0) {
          tick(at, beat + 4, 4);
        }
        continue;
      }
      const index = Math.floor(half / 8);
      const bar = view.bars.find((entry) => entry.index === index);
      backing(bar?.mode ?? view.stance, half % 8, index, view.flow.tier, at);
    }
    for (const { call } of view.bars) {
      if (!call || call.state === "broken") {
        continue;
      }
      if (call.actor === "boss") {
        if (inside(call.from)) {
          rise(when(call.from), when(call.beat));
        }
        if (inside(call.beat)) {
          hiss(when(call.beat), 0.9, 0.16, 2400);
          tone(when(call.beat), 47, 0.4, 0.26, { bend: 2.6 });
        }
      } else if (inside(call.beat)) {
        const notes = call.actor === "healer" ? [69, 76, 81] : [76, 83, 88];
        for (const [i, midi] of notes.entries()) {
          tone(when(call.beat) + i * 0.055, pitch(midi), 0.3, 0.06, { bend: 1 });
        }
      }
    }
  }

  function tick(at: number, n: number, of: number) {
    tone(at, n === of - 1 ? 1320 : 880, 0.07, 0.16, { type: "triangle", bend: 1 });
    hiss(at, 0.03, 0.07, 4000);
  }

  function event(happened: CoreEvent, at: number) {
    switch (happened.type) {
      case "armed": {
        const { key, move } = happened;
        if (key === "e" || key === "r") {
          accent(at);
          hand(kit, "q", at);
        } else {
          hand(kit, key, at, happened.grade === "perfect" ? 1 : 0.8);
          if (move === "break") {
            accent(at);
          }
        }
        break;
      }
      case "stray": {
        hiss(at, 0.02, 0.05, 1500);
        break;
      }
      case "interrupt": {
        swell?.gain.cancelScheduledValues(at);
        swell?.gain.setValueAtTime(0.0001, at);
        tone(at, pitch(64), 0.3, 0.1, { type: "square", bend: 1.8 });
        break;
      }
      case "impact": {
        tone(at, 41, 0.5, 0.3 * (happened.covered ? 0.5 : 1), { bend: 3 });
        hiss(at, 0.22, happened.covered ? 0.08 : 0.2, 900);
        break;
      }
      case "won":
      case "lost": {
        const notes = happened.type === "won" ? [60, 64, 67, 72] : [60, 59, 55, 52];
        for (const [i, midi] of notes.entries()) {
          tone(at + i * beatSeconds * 0.35, pitch(midi), 0.5, 0.1, { type: "triangle", bend: 1 });
        }
        break;
      }
      default: {
        break;
      }
    }
  }

  function stop() {
    const old = bus;
    old.gain.cancelScheduledValues(context.currentTime);
    old.gain.setValueAtTime(1, context.currentTime);
    old.gain.linearRampToValueAtTime(0, context.currentTime + 0.012);
    bus = makeBus();
    swell = null;
  }

  return {
    start() {},
    pump,
    event,
    audition: (key, at) => hand(kit, key, at, 0.55),
    tick,
    stop,
    destroy() {
      stop();
      bus.disconnect();
    },
  };
}
