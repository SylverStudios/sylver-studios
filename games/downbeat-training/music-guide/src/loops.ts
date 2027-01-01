/** Does a composer's file fit the loop? And the file made to fit, so that it can be heard anyway. */
import { BARS, barSeconds, loopSeconds, TEMPOS } from "./facts.ts";

/** Nearer than this, in seconds, is a fit: a sample or two of rounding. */
const CLOSE = 0.01;

export interface Verdict {
  fits: boolean;
  /** Seconds too long; negative for too short. */
  off: number;
  text: string;
}

export function judge(seconds: number, bpm: number): Verdict {
  const wanted = loopSeconds(bpm);
  const off = seconds - wanted;
  const loop = `${BARS} bars at ${bpm} BPM = ${wanted.toFixed(3)} s`;
  if (Math.abs(off) <= CLOSE) {
    return { fits: true, off, text: `Fits. ${seconds.toFixed(3)} s is ${loop}.` };
  }
  const by = Math.abs(off);
  const beats = (by * bpm) / 60;
  const other = TEMPOS.find((tempo) => Math.abs(seconds - loopSeconds(tempo)) <= CLOSE);
  const bars = Math.round(seconds / barSeconds(bpm));
  let text =
    `Does not fit. Your file is ${seconds.toFixed(3)} s and the loop is ${loop}. ` +
    `It is ${by.toFixed(3)} s too ${off > 0 ? "long" : "short"} ` +
    `(${beats < 0.1 ? `${Math.round(by * 1000)} ms` : `${beats.toFixed(2)} beats`}).`;
  if (other) {
    text += ` It is exactly ${BARS} bars at ${other} BPM: change the tempo above.`;
  } else if (bars > 0 && Math.abs(seconds - bars * barSeconds(bpm)) <= CLOSE) {
    text += ` It is ${bars} bars; the loop is ${BARS}.`;
  }
  text +=
    off > 0
      ? " Here the end is cut off so it stays in time."
      : " Here the gap is left silent so it stays in time.";
  return { fits: false, off, text };
}

/** Cut or padded with silence to exactly one loop. */
export function toLoop(context: BaseAudioContext, source: AudioBuffer, bpm: number) {
  const length = Math.round(loopSeconds(bpm) * source.sampleRate);
  const made = context.createBuffer(source.numberOfChannels, length, source.sampleRate);
  for (let channel = 0; channel < source.numberOfChannels; channel++) {
    made.copyToChannel(source.getChannelData(channel).slice(0, length), channel);
  }
  return made;
}
