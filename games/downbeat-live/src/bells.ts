import type { BarView, Form, HealerCombo } from "./contract.ts";
import { FORMS, HOME } from "./percussion/charts.js";

/**
 * A person's healer plays bells, made here from a few sine partials each, so they sing over the
 * tank's drums and in the band's chords.
 */
export interface Bells {
  ring(at: number, midi: number, combo: HealerCombo, level?: number): void;
  /** While she holds, a soft fifth sounds under the band; null lets it go. */
  hum(at: number, midi: number | null): void;
  /** A press that rang nothing. */
  thud(at: number): void;
  stop(): void;
}

/** Partials as [times the note, loudness, seconds to die away]. */
const PARTIALS: Record<HealerCombo, Array<[number, number, number]>> = {
  // A small bright bell.
  mend: [
    [1, 1, 0.9],
    [2.76, 0.35, 0.35],
    [5.4, 0.14, 0.12],
  ],
  // A plucked, lower one.
  ward: [
    [0.5, 0.9, 0.7],
    [1, 0.7, 0.55],
    [2, 0.3, 0.3],
    [3, 0.12, 0.15],
  ],
  dome: [
    [0.5, 0.6, 1.6],
    [1, 1, 1.4],
    [2.76, 0.3, 0.7],
    [4.07, 0.15, 0.4],
  ],
};
const PEAK = 0.13;

/** The note of the bar's chord that a healer's note sings. */
export function pitch(form: Form, bar: BarView | undefined, tone: number) {
  const chord = !bar || bar.step4 === 4 ? HOME : FORMS[form][bar.phrase].chords[bar.step4];
  return chord.tune[tone % chord.tune.length];
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function createBells(context: AudioContext, destination: AudioNode): Bells {
  let bus: GainNode | null = null;
  let drone: { out: GainNode; nodes: Array<OscillatorNode> } | null = null;

  function out() {
    if (!bus) {
      bus = context.createGain();
      bus.connect(destination);
    }
    return bus;
  }

  function sine(at: number, hz: number, level: number, decay: number) {
    const start = Math.max(context.currentTime, at);
    const source = context.createOscillator();
    const amp = context.createGain();
    source.frequency.value = hz;
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(level, start + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    source.connect(amp).connect(out());
    source.start(start);
    source.stop(start + decay + 0.02);
    source.onended = () => amp.disconnect();
  }

  function release(at: number) {
    if (drone) {
      const { out: amp, nodes } = drone;
      const from = Math.max(context.currentTime, at);
      amp.gain.setTargetAtTime(0, from, 0.04);
      for (const node of nodes) {
        node.stop(from + 0.3);
      }
      drone = null;
    }
  }

  return {
    ring(at, midi, combo, level = 1) {
      for (const [times, loud, decay] of PARTIALS[combo]) {
        sine(at, hz(midi) * times, PEAK * level * loud, decay);
      }
    },
    hum(at, midi) {
      release(at);
      if (midi === null) {
        return;
      }
      const start = Math.max(context.currentTime, at);
      const amp = context.createGain();
      amp.gain.setValueAtTime(0, start);
      amp.gain.linearRampToValueAtTime(PEAK * 0.3, start + 0.08);
      amp.connect(out());
      const nodes = [1, 1.5].map((times) => {
        const source = context.createOscillator();
        source.frequency.value = (hz(midi) / 2) * times;
        source.connect(amp);
        source.start(start);
        source.stop(start + 6);
        return source;
      });
      drone = { out: amp, nodes };
    },
    thud(at) {
      sine(at, 130, PEAK * 1.4, 0.14);
    },
    stop() {
      release(context.currentTime);
      const old = bus;
      if (old) {
        old.gain.setTargetAtTime(0, context.currentTime, 0.004);
        setTimeout(() => old.disconnect(), 60);
        bus = null;
      }
    },
  };
}
