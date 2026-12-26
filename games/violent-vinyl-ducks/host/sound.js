/**
 * Plays sounds by event name. `audio/manifest.json` says which files each event has, and how to play
 * them; the README explains it. Nothing is heard until the visitor clicks or presses a key, because
 * browsers do not allow it.
 *
 * Three buses feed the master volume: music, effects and the narrator. Music and effects pass through
 * a filter that closes when the camera goes under water; the narrator does not.
 */

/** A sound that took longer than this to load belongs to a moment that has passed. */
const LATE_SECONDS = 0.25;
/** Effects that may sound at once. A louder newcomer replaces the quietest. */
const MOST_EFFECTS = 14;
/** Copies of one effect that may sound at once. */
const MOST_ALIKE = 3;
/** Two copies of one effect closer together than this sound like one, only louder. */
const NEAREST_ALIKE = 0.045;
/** Decoded music is large, so only this many tracks are kept. */
const MOST_MUSIC = 3;
const OPEN_HERTZ = 20_000;
const SUNK_HERTZ = 420;

const report = (promise) => promise.catch((error) => console.error(error));
const address = (file) => new URL(`audio/${file}`, import.meta.url);
const busOf = (name) =>
  name.startsWith("narrator.") ? "voice" : /^(music|ambience)\./.test(name) ? "music" : "effects";

export class Sound {
  constructor(memory) {
    this.memory = memory;
    this.context = null;
    this.events = {};
    this.buffers = new Map();
    this.latest = new Map();
    /** What should be looping, by event name. It is kept while there is no sound yet. */
    this.held = new Map();
    /** Effects that are sounding now. */
    this.voices = new Set();
    this.volume = 1;
    this.sunk = 0;
    this.speaking = null;
    this.ready = this.open();
    report(this.ready);
    for (const name of ["pointerup", "keydown"]) {
      addEventListener(name, () => report(this.wake()));
    }
    // A hidden page stops drawing, so it should stop talking too.
    document.addEventListener("visibilitychange", () => {
      if (this.context) {
        report(document.hidden ? this.context.suspend() : this.context.resume());
      }
    });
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

  /** Builds the buses once there is a context. */
  wire() {
    const context = new AudioContext();
    const master = context.createGain();
    const filter = context.createBiquadFilter();
    const squash = context.createDynamicsCompressor();
    filter.type = "lowpass";
    filter.frequency.value = OPEN_HERTZ;
    master.gain.value = this.volume;
    squash.threshold.value = -10;
    squash.ratio.value = 6;
    filter.connect(master);
    master.connect(squash).connect(context.destination);
    this.buses = {};
    for (const [name, into] of [
      ["music", filter],
      ["effects", filter],
      ["voice", master],
    ]) {
      this.buses[name] = context.createGain();
      this.buses[name].connect(into);
    }
    this.master = master;
    this.filter = filter;
    this.context = context;
    this.muffle(this.sunk);
  }

  async wake() {
    if (this.running || document.hidden) {
      return;
    }
    const first = !this.context;
    if (first) {
      this.wire();
    }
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
      this.forget(file);
    }
    return buffer;
  }

  /** Drops the music that has gone longest unused, unless it is playing. */
  forget(latest) {
    if (!latest.startsWith("music/")) {
      return;
    }
    const playing = new Set([...this.held.values()].map(({ file }) => file));
    const music = [...this.buffers.keys()].filter((file) => file.startsWith("music/"));
    for (const file of music.slice(0, Math.max(0, music.length - MOST_MUSIC))) {
      if (!playing.has(file) && file !== latest) {
        this.buffers.delete(file);
      }
    }
  }

  /** One of a few choices for a name, but not the one it had last. */
  choose(name, choices) {
    const fresh = choices.filter((choice) => choice !== this.latest.get(name));
    const choice = fresh[Math.floor(Math.random() * fresh.length)] ?? choices[0];
    this.latest.set(name, choice);
    return choice;
  }

  voice(name, buffer, volume, rate, pan) {
    const event = this.events[name];
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const side = this.context.createStereoPanner();
    const bend = 1 + (Math.random() * 2 - 1) * (event.pitch ?? 0);
    source.buffer = buffer;
    source.playbackRate.value = rate * bend;
    gain.gain.value = volume * (event.volume ?? 1);
    side.pan.value = pan;
    source.connect(gain).connect(side).connect(this.buses[busOf(name)]);
    return { name, source, gain, level: gain.gain.value, began: this.context.currentTime };
  }

  /** Makes room for an effect of this loudness. Returns false if it is not worth playing. */
  admit(name, level) {
    const now = this.context.currentTime;
    const alike = [...this.voices].filter((voice) => voice.name === name);
    if (alike.some((voice) => now - voice.began < NEAREST_ALIKE)) {
      return false;
    }
    const crowd =
      alike.length >= MOST_ALIKE ? alike : this.voices.size >= MOST_EFFECTS ? [...this.voices] : [];
    if (crowd.length === 0) {
      return true;
    }
    const quietest = crowd.reduce((a, b) => (a.level <= b.level ? a : b));
    if (quietest.level > level) {
      return false;
    }
    quietest.gain.gain.setTargetAtTime(0, now, 0.015);
    quietest.source.stop(now + 0.1);
    this.voices.delete(quietest);
    return true;
  }

  async play(name, volume, rate, pan) {
    const event = this.events[name];
    if (!event?.files?.length || !this.running) {
      return;
    }
    const asked = this.context.currentTime;
    const buffer = await this.buffer(this.choose(name, event.files));
    if (!this.running || this.context.currentTime - asked > LATE_SECONDS) {
      return;
    }
    if (!this.admit(name, volume * (event.volume ?? 1))) {
      return;
    }
    const voice = this.voice(name, buffer, volume, rate, pan);
    this.voices.add(voice);
    voice.source.addEventListener("ended", () => this.voices.delete(voice));
    voice.source.start();
  }

  /** Gets a sound ready, so that it starts on time when it is wanted. */
  async prepare(name) {
    await this.ready;
    if (this.context) {
      await Promise.all((this.events[name]?.files ?? []).map((file) => this.buffer(file)));
    }
  }

  async hold(name, volume, rate, fade) {
    const wish = this.held.get(name);
    if (wish) {
      Object.assign(wish, { volume, rate, fade });
      this.follow(name, wish);
    } else if (volume > 0) {
      const fresh = { volume, rate, fade, voice: null, starting: false, file: null };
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
    wish.file = this.choose(name, event.files);
    const buffer = await this.buffer(wish.file);
    if (this.held.get(name) !== wish || !this.running) {
      wish.starting = false;
      return;
    }
    const { loopStart = 0, loopEnd = buffer.duration } = event;
    wish.voice = this.voice(name, buffer, 0, wish.rate, 0);
    Object.assign(wish.voice.source, { loop: true, loopStart, loopEnd });
    // Every music track has the same bars, so a new one joins at the bar the others have reached.
    const reached = this.context.currentTime % (loopEnd - loopStart);
    wish.voice.source.start(0, loopStart + reached);
    this.follow(name, wish);
  }

  /** Eases a loop to its latest volume and speed over `fade` seconds, and ends it at volume 0. */
  follow(name, { volume, rate, fade, voice }) {
    if (voice) {
      const now = this.context.currentTime;
      const ease = Math.max(fade, 0.02) / 3;
      voice.gain.gain.setTargetAtTime(volume * (this.events[name].volume ?? 1), now, ease);
      voice.source.playbackRate.setTargetAtTime(rate, now, ease);
      if (volume <= 0) {
        voice.source.stop(now + ease * 6);
      }
    }
    if (volume <= 0) {
      this.held.delete(name);
    }
  }

  /** Speaks one line. The caption shows even when there is no sound. */
  async say(name, id) {
    await this.ready;
    const element = document.getElementById(id);
    if (element) {
      element.textContent = this.events[name]?.caption ?? "";
    }
    const event = this.events[name];
    if (!event?.files?.length || !this.running) {
      return;
    }
    const buffer = await this.buffer(event.files[0]);
    if (!this.running) {
      return;
    }
    // The game leaves room between lines. If one is still going, the newer one matters more.
    this.speaking?.source.stop();
    this.speaking = this.voice(name, buffer, 1, 1, 0);
    this.speaking.source.start();
  }

  /** The volume of everything: 0 is mute. */
  level(volume) {
    this.volume = volume;
    this.master?.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
  }

  /** How far under water the listener is, 0 to 1. Music and effects go dull; the narrator does not. */
  muffle(amount) {
    this.sunk = amount;
    if (this.filter) {
      const hertz = OPEN_HERTZ * (SUNK_HERTZ / OPEN_HERTZ) ** amount;
      this.filter.frequency.setTargetAtTime(hertz, this.context.currentTime, 0.08);
    }
  }

  imports() {
    const { memory } = this;
    return {
      host_sound_play: (name, length, volume, rate, pan) => {
        report(this.play(memory.text(name, length), volume, rate, pan));
      },
      host_sound_hold: (name, length, volume, rate, fade) => {
        report(this.hold(memory.text(name, length), volume, rate, fade));
      },
      host_sound_say: (name, length, caption, captionLength) => {
        report(this.say(memory.text(name, length), memory.text(caption, captionLength)));
      },
      host_sound_prepare: (name, length) => {
        report(this.prepare(memory.text(name, length)));
      },
      host_sound_level: (volume) => this.level(volume),
      host_sound_muffle: (amount) => this.muffle(amount),
    };
  }
}
