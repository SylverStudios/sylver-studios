/**
 * Plays sounds by event name. `audio/manifest.json` says which files each event has, and how to play
 * them; the README explains it. Nothing is heard until the visitor clicks or presses a key, because browsers do not allow it.
 */
const FADE_SECONDS = 0.6;
/** A sound that took longer than this to load belongs to a moment that has passed. */
const LATE_SECONDS = 0.25;

const report = (promise) => promise.catch((error) => console.error(error));
const address = (file) => new URL(`audio/${file}`, import.meta.url);

export class Sound {
  constructor(memory) {
    this.memory = memory;
    this.context = null;
    this.events = {};
    /** Lines to choose from for a moment that has several. */
    this.groups = {};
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
      ({ events: this.events, groups: this.groups = {} } = await response.json());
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
    for (const file of Object.values(this.events).flatMap(({ files }) => files)) {
      if (file.startsWith("sfx/")) {
        await (await fetch(address(file))).arrayBuffer();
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

  /** One of a few choices for a name, but not the one it had last. */
  choose(name, choices) {
    const fresh = choices.filter((choice) => choice !== this.latest.get(name));
    const choice = fresh[Math.floor(Math.random() * fresh.length)] ?? choices[0];
    this.latest.set(name, choice);
    return choice;
  }

  voice(event, buffer, volume, rate, pan) {
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const side = this.context.createStereoPanner();
    const bend = 1 + (Math.random() * 2 - 1) * (event.pitch ?? 0);
    source.buffer = buffer;
    source.playbackRate.value = rate * bend;
    gain.gain.value = volume * (event.volume ?? 1);
    side.pan.value = pan;
    source.connect(gain).connect(side).connect(this.context.destination);
    return { source, gain };
  }

  async play(name, volume, rate, pan) {
    const event = this.events[name];
    if (!event?.files?.length || !this.running) {
      return;
    }
    const asked = this.context.currentTime;
    const buffer = await this.buffer(this.choose(name, event.files));
    if (event.caption || this.context.currentTime - asked < LATE_SECONDS) {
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
    const buffer = await this.buffer(this.choose(name, event.files));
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
      voice.gain.gain.setTargetAtTime(
        volume * (this.events[name].volume ?? 1),
        now,
        FADE_SECONDS / 3,
      );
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
    const line = this.groups[name] ? this.choose(name, this.groups[name]) : name;
    const element = document.getElementById(id);
    if (element) {
      element.textContent = this.events[line]?.caption ?? "";
    }
    await this.play(line, 1, 1, 0);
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
