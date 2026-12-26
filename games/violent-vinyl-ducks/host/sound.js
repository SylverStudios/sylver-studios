/**
 * Plays sounds by event name. `audio/manifest.json` says which files each event has; see the README.
 * Nothing is heard until the visitor clicks or presses a key, because browsers do not allow it.
 */
const FADE = 0.4;

const report = (promise) => promise.catch((error) => console.error(error));

export class Sound {
  constructor(memory) {
    this.memory = memory;
    this.context = null;
    this.events = {};
    this.buffers = new Map();
    this.held = new Map();
    this.ready = this.open();
    const wake = () => {
      this.context ??= new AudioContext();
      this.context.resume();
    };
    addEventListener("pointerdown", wake);
    addEventListener("keydown", wake);
  }

  async open() {
    const response = await fetch(new URL("audio/manifest.json", import.meta.url));
    if (response.ok) {
      ({ events: this.events } = await response.json());
    }
  }

  /** Fetches and decodes a file once. */
  buffer(file) {
    let buffer = this.buffers.get(file);
    if (!buffer) {
      buffer = fetch(new URL(`audio/${file}`, import.meta.url))
        .then((response) => response.arrayBuffer())
        .then((bytes) => this.context.decodeAudioData(bytes));
      buffer.catch((error) => console.error(file, error));
      this.buffers.set(file, buffer);
    }
    return buffer;
  }

  async source(name, volume, rate, pan) {
    const event = this.events[name];
    if (!event || this.context?.state !== "running" || !event.files?.length) {
      return null;
    }
    const asked = this.context.currentTime;
    const buffer = await this.buffer(event.files[Math.floor(Math.random() * event.files.length)]);
    // A sound that took this long to load belongs to a moment that has passed.
    if (!event.loop && this.context.currentTime - asked > 0.25) {
      return null;
    }
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const side = this.context.createStereoPanner();
    const vary = event.pitch ?? 0;
    source.buffer = buffer;
    source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    source.loop = Boolean(event.loop);
    source.loopStart = event.loopStart ?? 0;
    source.loopEnd = event.loopEnd ?? 0;
    gain.gain.value = volume * (event.volume ?? 1);
    side.pan.value = pan;
    source.connect(gain).connect(side).connect(this.context.destination);
    return { source, gain, scale: event.volume ?? 1 };
  }

  async play(name, volume, rate, pan) {
    (await this.source(name, volume, rate, pan))?.source.start();
  }

  async hold(name, volume, rate) {
    const now = this.held.get(name);
    if (now) {
      Object.assign(now, { volume, rate });
      this.follow(name, now);
      return;
    }
    if (volume <= 0 || !this.events[name] || this.context?.state !== "running") {
      return;
    }
    const entry = { volume, rate, voice: null };
    this.held.set(name, entry);
    entry.voice = await this.source(name, 0, rate, 0);
    entry.voice?.source.start();
    this.follow(name, entry);
  }

  /** Eases a held sound to its latest volume and speed. */
  follow(name, { volume, rate, voice }) {
    if (!voice) {
      return;
    }
    const time = this.context.currentTime;
    voice.gain.gain.setTargetAtTime(volume * voice.scale, time, FADE / 3);
    voice.source.playbackRate.setTargetAtTime(rate, time, FADE / 3);
    if (volume <= 0) {
      voice.source.stop(time + FADE * 2);
      this.held.delete(name);
    }
  }

  say(name, id) {
    const element = document.getElementById(id);
    if (element) {
      element.textContent = this.events[name]?.caption ?? "";
    }
    return this.play(name, 1, 1, 0);
  }

  imports() {
    const { memory } = this;
    return {
      host_sound_play: (name, length, volume, rate, pan) => {
        report(this.play(memory.text(name, length), volume, rate, pan));
      },
      host_sound_hold: (name, length, volume, rate) => {
        report(this.hold(memory.text(name, length), volume, rate));
      },
      host_sound_say: (name, length, caption, captionLength) => {
        report(this.say(memory.text(name, length), memory.text(caption, captionLength)));
      },
    };
  }
}
