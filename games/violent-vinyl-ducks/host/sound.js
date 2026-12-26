/**
 * Plays sounds by event name. `audio/manifest.json` says which files each event has, and how to play
 * them. Nothing is heard until the visitor clicks or presses a key, because browsers do not allow it.
 */
const FADE_SECONDS = 0.6;
/** A sound that took longer than this to load belongs to a moment that has passed. */
const LATE_SECONDS = 0.25;
const SEMITONES = 12;

const report = (promise) => promise.catch((error) => console.error(error));
const address = (file) => new URL(`audio/${file}`, import.meta.url);

export class Sound {
  constructor(memory) {
    this.memory = memory;
    this.context = null;
    this.events = {};
    this.buffers = new Map();
    this.latest = new Map();
    /** What should be looping, by event name. It is kept while there is no sound yet. */
    this.held = new Map();
    this.ready = this.open();
    report(this.ready);
    for (const name of ["pointerup", "keydown"]) {
      addEventListener(name, () => report(this.wake()));
    }
  }

  async open() {
    const response = await fetch(address("manifest.json"));
    if (response.ok) {
      ({ events: this.events } = await response.json());
    }
  }

  get running() {
    return this.context?.state === "running";
  }

  async wake() {
    if (this.running) {
      return;
    }
    const first = !this.context;
    this.context ??= new AudioContext();
    await Promise.all([this.context.resume(), this.ready]);
    if (!this.running) {
      return;
    }
    for (const [name, wish] of this.held) {
      report(this.begin(name, wish));
    }
    if (first) {
      await this.download();
    }
  }

  /** Gets the short sounds into the browser's cache, so the first one of each is not late. */
  async download() {
    for (const { kind, files } of Object.values(this.events)) {
      if (kind === "sfx") {
        for (const { src } of files) {
          await (await fetch(address(src))).arrayBuffer();
        }
      }
    }
  }

  /** Fetches and decodes a file once. */
  buffer(file) {
    let buffer = this.buffers.get(file);
    if (!buffer) {
      buffer = fetch(address(file))
        .then((response) => response.arrayBuffer())
        .then((bytes) => this.context.decodeAudioData(bytes));
      this.buffers.set(file, buffer);
    }
    return buffer;
  }

  /** One of an event's files, but not the one it used last. */
  choose(name) {
    const { files } = this.events[name];
    const fresh = files.filter((file) => file !== this.latest.get(name));
    const file = fresh[Math.floor(Math.random() * fresh.length)] ?? files[0];
    this.latest.set(name, file);
    return file;
  }

  voice(event, buffer, volume, rate, pan) {
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const side = this.context.createStereoPanner();
    const bend = (Math.random() * 2 - 1) * (event.pitch ?? 0);
    source.buffer = buffer;
    source.playbackRate.value = rate * 2 ** (bend / SEMITONES);
    gain.gain.value = volume * event.volume;
    side.pan.value = pan;
    source.connect(gain).connect(side).connect(this.context.destination);
    return { source, gain };
  }

  async play(name, volume, rate, pan, file = null) {
    const event = this.events[name];
    if (!event || !this.running) {
      return;
    }
    const asked = this.context.currentTime;
    const buffer = await this.buffer((file ?? this.choose(name)).src);
    if (event.kind === "voice" || this.context.currentTime - asked < LATE_SECONDS) {
      this.voice(event, buffer, volume, rate, pan).source.start();
    }
  }

  async hold(name, volume, rate) {
    const wish = this.held.get(name);
    if (wish) {
      Object.assign(wish, { volume, rate });
      this.follow(name, wish);
    } else if (volume > 0) {
      const fresh = { volume, rate, voice: null, starting: false };
      this.held.set(name, fresh);
      await this.ready;
      await this.begin(name, fresh);
    }
  }

  async begin(name, wish) {
    const event = this.events[name];
    if (!event || !this.running || wish.voice || wish.starting) {
      return;
    }
    wish.starting = true;
    const buffer = await this.buffer(this.choose(name).src);
    if (this.held.get(name) !== wish) {
      return;
    }
    const { loopStart = 0, loopEnd = buffer.duration } = event;
    wish.voice = this.voice(event, buffer, 0, wish.rate, 0);
    Object.assign(wish.voice.source, { loop: true, loopStart, loopEnd });
    // Every music track has the same bars, so a new one joins at the bar the others have reached.
    const reached = this.context.currentTime % (loopEnd - loopStart);
    wish.voice.source.start(0, loopStart + reached);
    this.follow(name, wish);
  }

  /** Eases a loop to its latest volume and speed, and ends it at volume 0. */
  follow(name, { volume, rate, voice }) {
    if (voice) {
      const now = this.context.currentTime;
      voice.gain.gain.setTargetAtTime(volume * this.events[name].volume, now, FADE_SECONDS / 3);
      voice.source.playbackRate.setTargetAtTime(rate, now, FADE_SECONDS / 3);
      if (volume <= 0) {
        voice.source.stop(now + FADE_SECONDS * 2);
      }
    }
    if (volume <= 0) {
      this.held.delete(name);
    }
  }

  /** The caption shows even when there is no sound. */
  async say(name, id) {
    await this.ready;
    if (!this.events[name]) {
      return;
    }
    const line = this.choose(name);
    const element = document.getElementById(id);
    if (element) {
      element.textContent = line.caption ?? "";
    }
    if (line.src) {
      await this.play(name, 1, 1, 0, line);
    }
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
