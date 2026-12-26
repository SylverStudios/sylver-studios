/**
 * Runs in the page before the game does. The game gets a clock that only moves when it is told to,
 * so a slow machine still draws every frame, and a sound card that renders to memory in step with
 * it. What comes out is the game's own picture and its own mix, however long each frame took.
 */
const stemOf = (key) =>
  key.startsWith("voice-") ? "voice" : /^(music|sting|layer)-/.test(key) ? "music" : "effects";

(() => {
  const FPS = 60;
  const RATE = 48_000;
  const STEMS = ["voice", "music", "effects"];
  const { seed, startsAt, seconds, voice } = window.rigOptions;
  const real = {
    fetch: window.fetch.bind(window),
    timeout: window.setTimeout.bind(window),
    now: Date.now.bind(Date),
  };

  let dice = seed;
  Math.random = () => {
    dice = (dice + 0x6d_2b_79_f5) | 0;
    let mixed = Math.imul(dice ^ (dice >>> 15), 1 | dice);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };

  let frame = 0;
  const elapsed = () => (frame * 1000) / FPS;
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...from) {
      super(...(from.length === 0 ? [startsAt + elapsed()] : from));
    }
    static now() {
      return startsAt + Math.round(elapsed());
    }
  };
  performance.now = elapsed;

  let lastId = 0;
  let painting = new Map();
  const timers = new Map();
  window.requestAnimationFrame = (paint) => {
    painting.set(++lastId, paint);
    return lastId;
  };
  window.cancelAnimationFrame = (id) => painting.delete(id);
  const schedule =
    (repeats) =>
    (run, ms = 0, ...rest) => {
      timers.set(++lastId, { run, rest, at: elapsed() + ms, every: repeats ? Math.max(1, ms) : 0 });
      return lastId;
    };
  window.setTimeout = schedule(false);
  window.setInterval = schedule(true);
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id);

  /** Everything on its way from the server or the decoder. The clock waits for it. */
  let pending = 0;
  const waitFor = (promise) => {
    pending += 1;
    const done = () => (pending -= 1);
    promise.then(done, done);
    return promise;
  };
  window.fetch = (...args) =>
    waitFor(
      real
        .fetch(...args)
        .then(async (response) => new Response(await response.arrayBuffer(), response)),
    );
  const send = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "send").value;
  XMLHttpRequest.prototype.send = function (...args) {
    waitFor(
      new Promise((done) => {
        this.addEventListener("loadend", done, { once: true });
      }),
    );
    return send.apply(this, args);
  };
  const source = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    ...source,
    set(value) {
      waitFor(
        new Promise((done) => {
          this.addEventListener("load", done, { once: true });
          this.addEventListener("error", done, { once: true });
        }),
      );
      source.set.call(this, value);
    },
  });
  const settle = async () => {
    for (let quiet = 0; quiet < 2;) {
      await new Promise((done) => {
        real.timeout(done, 0);
      });
      quiet = pending === 0 ? quiet + 1 : 0;
    }
  };

  /** As text, because the browser's driver reads along and trips over raw bytes now and then. */
  const post = async (path, parts) => {
    const reader = new FileReader();
    await new Promise((done) => {
      reader.onload = done;
      reader.readAsDataURL(new Blob(parts));
    });
    await real.fetch(path, { method: "POST", body: reader.result });
  };

  let sound = null;
  window.AudioContext = function () {
    const context = new OfflineAudioContext(STEMS.length * 2, seconds * RATE, RATE);
    context.destination.channelInterpretation = "discrete";
    const decode = context.decodeAudioData.bind(context);
    context.decodeAudioData = (...args) => waitFor(decode(...args));
    Object.defineProperties(context, {
      state: { get: () => "running" },
      close: { value: () => Promise.resolve() },
    });
    const resume = context.resume.bind(context);
    context.resume = () => Promise.resolve();
    const merger = context.createChannelMerger(STEMS.length * 2);
    merger.connect(context.destination);
    const stems = Object.fromEntries(
      STEMS.map((name, i) => {
        const splitter = context.createChannelSplitter(2);
        splitter.connect(merger, 0, i * 2);
        splitter.connect(merger, 1, i * 2 + 1);
        const stem = context.createGain();
        stem.channelCount = 2;
        stem.channelCountMode = "explicit";
        stem.connect(splitter);
        return [name, stem];
      }),
    );
    sound = { context, resume, stems, from: frame, held: context.suspend(0), rendered: null };
    sound.rendered = context.startRendering();
    return context;
  };
  window.webkitAudioContext = window.AudioContext;

  const log = [];
  const at = () => (frame - rig.recordedFrom) / FPS;

  /** Every sound goes to the stem it belongs to instead of straight to the speakers. */
  const tapSound = (game) => {
    const manager = game.sound;
    const add = manager.add.bind(manager);
    manager.add = (key, config) => {
      const track = add(key, config);
      const last = track.pannerNode ?? track.volumeNode;
      last.disconnect();
      sound.stems[stemOf(key)].gain.value = manager.volume;
      last.connect(sound.stems[stemOf(key)]);
      const play = track.play.bind(track);
      track.play = (...args) => {
        log.push({ t: at(), sound: key, seconds: track.duration });
        return play(...args);
      };
      return track;
    };
  };

  /** He says what the shot list wants of what that moment has, or holds his tongue. */
  const directVoice = (scene) => {
    const { audio } = scene;
    audio.speak = (moment) => {
      const wanted = voice[moment];
      const clip = Array.isArray(wanted) ? wanted.shift() : wanted;
      if (!clip) {
        return false;
      }
      audio.hush();
      log.push({ t: at(), moment, clip });
      void audio.say({ clip, rank: "showpiece", sound: null });
      return true;
    };
  };

  let steps = [];
  let film = [];
  let tapped = false;
  const step = async () => {
    await settle();
    frame += 1;
    const now = elapsed();
    if (sound) {
      await sound.held;
      const next = (frame - sound.from) / FPS;
      sound.held = sound.context.suspend(next);
      await sound.resume();
      await sound.held;
    }
    const scene = rig.scene;
    if (scene?.audio && scene.audio !== tapped) {
      tapped = scene.audio;
      directVoice(scene);
    }
    while (steps.length > 0 && steps[0].at <= at() + 1e-6) {
      steps.shift().act(scene, rig);
    }
    for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at <= now && timers.has(id)) {
        if (timer.every) {
          timer.at += timer.every;
        } else {
          timers.delete(id);
        }
        timer.run(...timer.rest);
      }
    }
    const paints = painting;
    painting = new Map();
    paints.forEach((paint) => paint(now));
  };

  const rig = {
    recordedFrom: 0,
    pointer: { x: 0, y: 0, shown: false, down: false },
    get scene() {
      return window.game?.scene.getScene("game");
    },

    get tall() {
      return window.game.scale.height > window.game.scale.width;
    },

    /** Takes the game as far as its first card. */
    async open() {
      while (document.body?.dataset.ready !== "true") {
        await step();
        if (window.game?.sound?.context && !window.game.tapped) {
          window.game.tapped = true;
          tapSound(window.game);
        }
      }
      await step();
    },

    async skip(count) {
      for (let i = 0; i < count; i++) {
        await step();
      }
    },

    /** Changes the game's state directly, to stage a scene. */
    set(change) {
      const { session } = rig.scene;
      session.state = change(session.state);
    },
    slot(id, patch) {
      rig.set((state) => ({
        ...state,
        mechanics: { ...state.mechanics, [id]: { ...state.mechanics[id], ...patch } },
      }));
    },

    key(key) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
    },
    /** In art pixels, like everything in the game's layout. */
    mouse(type, x, y) {
      const { zoom } = window.game.scale;
      const canvas = window.game.canvas;
      const event = { clientX: x * zoom, clientY: y * zoom, button: 0, bubbles: true };
      canvas.dispatchEvent(
        new MouseEvent(type, { ...event, buttons: type === "mousedown" ? 1 : 0 }),
      );
    },
    click(x, y) {
      Object.assign(rig.pointer, { x, y });
      rig.mouse("mousemove", x, y);
      rig.mouse("mousedown", x, y);
      rig.mouse("mouseup", x, y);
      rig.pointer.pressed = frame;
    },
    /** Slides the pointer somewhere, where it can be seen. */
    move(x, y, ms) {
      const from = { ...rig.pointer };
      const began = elapsed();
      rig.pointer.shown = true;
      const slide = () => {
        const share = Math.min(1, (elapsed() - began) / ms);
        const eased = share * share * (3 - 2 * share);
        rig.pointer.x = from.x + (x - from.x) * eased;
        rig.pointer.y = from.y + (y - from.y) * eased;
        rig.mouse("mousemove", rig.pointer.x, rig.pointer.y);
        if (share < 1) {
          window.setTimeout(slide, 1);
        }
      };
      slide();
    },
    /** A press on whatever a shop button, a chair or the like says its middle is. */
    press(spot) {
      rig.click(spot.x, spot.y);
    },

    /** Films this many frames and sends them over as they come. */
    async film(count, script) {
      rig.recordedFrom = frame + 1;
      // The steps come over as source, because functions cannot cross into the page.
      // oxlint-disable-next-line no-eval
      steps = script.map(({ at: when, act }) => ({ at: when, act: (0, eval)(`(${act})`) }));
      const { width, height } = window.game.scale;
      const { gl } = window.game.renderer;
      const pointer = [];
      for (let i = 0; i < count; i++) {
        await step();
        const picture = new Uint8Array(width * height * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, picture);
        film.push(picture);
        const { x, y, shown, pressed } = rig.pointer;
        pointer.push(
          shown ? [Math.round(x), Math.round(y), pressed && frame - pressed < 7 ? 1 : 0] : null,
        );
        if (film.length === 12 || i === count - 1) {
          await post("/film", film);
          film = [];
        }
      }
      return { width, height, pointer, log };
    },

    /** Lets the sound run out, and sends over the part that was filmed. */
    async listen(count) {
      await sound.held;
      await sound.resume();
      const mix = await sound.rendered;
      const from = Math.round(((rig.recordedFrom - sound.from) * RATE) / FPS);
      const length = Math.min(mix.length - from, Math.round((count * RATE) / FPS));
      const woven = new Float32Array(length * mix.numberOfChannels);
      for (let channel = 0; channel < mix.numberOfChannels; channel++) {
        const track = mix.getChannelData(channel);
        for (let i = 0; i < length; i++) {
          woven[i * mix.numberOfChannels + channel] = track[from + i];
        }
      }
      await post("/sound", [woven]);
      return { channels: mix.numberOfChannels, rate: RATE, stems: STEMS };
    },
  };
  window.rig = rig;
})();
