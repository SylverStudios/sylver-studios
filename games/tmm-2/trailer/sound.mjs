// Mixing: what the takes recorded, the score under it, and room for his voice.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FFMPEG, MUSIC, PUBLIC, TAKES } from "./paths.mjs";

export const RATE = 48_000;
const LOOP_LEAD = 0.25;
/** How far the score steps back while he talks, and how fast it goes and comes back. */
const DUCK = { to: 0.3, down: 0.03, up: 0.3 };
/** The effects step back by a part of that: they are what the picture is doing. */
const EFFECTS = 0.55;

const decoded = new Map();
function decode(file) {
  if (!decoded.has(file)) {
    const own = join(MUSIC, `${file}.mp3`);
    const raw = execFileSync(
      FFMPEG,
      [
        "-v",
        "error",
        "-i",
        existsSync(own) ? own : join(PUBLIC, "audio", `${file}.mp3`),
        "-f",
        "f32le",
        "-ac",
        "2",
        "-ar",
        `${RATE}`,
        "-",
      ],
      { maxBuffer: 2 ** 29 },
    );
    decoded.set(
      file,
      new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)),
    );
  }
  return decoded.get(file);
}

/** One track of the mix, as interleaved stereo. */
class Track {
  constructor(seconds) {
    this.samples = new Float32Array(Math.ceil(seconds * RATE) * 2);
  }

  /** Adds a stretch of `source`, with short fades so that no cut clicks. */
  add(
    source,
    {
      at,
      from = 0,
      seconds,
      gain = 1,
      fadeIn = 0.004,
      fadeOut = 0.01,
      channel = 0,
      channels = 2,
      loop,
    },
  ) {
    const start = Math.round(at * RATE);
    const first = Math.round(from * RATE);
    const count = Math.round(seconds * RATE);
    const frames = source.length / channels;
    for (let i = 0; i < count; i++) {
      let read = first + i;
      if (loop && read >= loop.end) {
        read = loop.start + ((read - loop.start) % (loop.end - loop.start));
      }
      const write = (start + i) * 2;
      if (read >= frames || write + 1 >= this.samples.length) {
        break;
      }
      const level = gain * Math.min(1, i / (fadeIn * RATE), (count - i) / (fadeOut * RATE));
      this.samples[write] += source[read * channels + channel] * level;
      this.samples[write + 1] += source[read * channels + channel + 1] * level;
    }
  }
}

/** How loud his voice is, as a gain for everything that has to make room for it. */
function ducking(voice) {
  const gains = new Float32Array(voice.length / 2);
  const hold = Math.round(0.16 * RATE);
  let since = Infinity;
  let gain = 1;
  for (let i = 0; i < gains.length; i++) {
    // Looks ahead, so that the first syllable already has room.
    const ahead = Math.min(gains.length - 1, i + Math.round(0.05 * RATE)) * 2;
    since = Math.abs(voice[ahead]) + Math.abs(voice[ahead + 1]) > 0.02 ? 0 : since + 1;
    const target = since < hold ? DUCK.to : 1;
    const speed = target < gain ? DUCK.down : DUCK.up;
    gain += (target - gain) * (1 - Math.exp(-1 / (speed * RATE)));
    gains[i] = gain;
  }
  return gains;
}

function save(samples, file) {
  const header = Buffer.alloc(44);
  const bytes = samples.length * 4;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + bytes, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(3, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 8, 28);
  header.writeUInt16LE(8, 32);
  header.writeUInt16LE(32, 34);
  header.write("data", 36);
  header.writeUInt32LE(bytes, 40);
  writeFileSync(file, Buffer.concat([header, Buffer.from(samples.buffer)]));
}

/** Writes voice.wav, music.wav, effects.wav and mix.wav. */
export function mix({ clips, music, total }, folder) {
  const voice = new Track(total);
  const score = new Track(total);
  const effects = new Track(total);
  for (const clip of clips) {
    for (const { file, at, gain = 0.7, seconds = 8 } of clip.sounds ?? []) {
      effects.add(decode(file), { at: clip.start + at, seconds, gain });
    }
    if (!clip.take) {
      continue;
    }
    const raw = readFileSync(join(TAKES, `${clip.take}.f32`));
    const source = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const { tail = 0, gains = {} } = clip;
    const { voice: said = 1, effects: heard = 0.8, music: played = 0 } = gains;
    const part = { at: clip.start, from: clip.from, seconds: clip.seconds + tail, channels: 6 };
    voice.add(source, { ...part, channel: 0, gain: said });
    score.add(source, { ...part, channel: 2, gain: played });
    effects.add(source, { ...part, channel: 4, gain: heard, fadeOut: tail || 0.02 });
  }
  for (const { track, bpm, bars, bar = 0, start, seconds, gain = 0.5, fadeIn, fadeOut } of music) {
    const length = 240 / bpm;
    score.add(decode(track), {
      at: start,
      from: LOOP_LEAD + bar * length,
      seconds,
      gain,
      fadeIn,
      fadeOut,
      loop: bars && {
        start: Math.round(LOOP_LEAD * RATE),
        end: Math.round((LOOP_LEAD + bars * length) * RATE),
      },
    });
  }
  const gains = ducking(voice.samples);
  const all = new Float32Array(voice.samples.length);
  for (let i = 0; i < all.length; i++) {
    score.samples[i] *= gains[i >> 1];
    effects.samples[i] *= gains[i >> 1] ** EFFECTS;
    all[i] = voice.samples[i] + score.samples[i] + effects.samples[i];
  }
  save(voice.samples, join(folder, "voice.wav"));
  save(score.samples, join(folder, "music.wav"));
  save(effects.samples, join(folder, "effects.wav"));
  save(all, join(folder, "mix.wav"));
}
