import type { BarView, Form } from "./contract.ts";
import { FORMS, HOME } from "./percussion/charts.js";

/**
 * The drone under a healer's ward, and the note of the bar's chord that each of hers sings. Her
 * strokes themselves are the training room's voices.
 */
export interface Bells {
  /** While she holds, a soft fifth sounds under the band; null lets it go. */
  hum(at: number, midi: number | null): void;
  stop(): void;
}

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
