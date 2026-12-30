// Runs in the page before any of the game does, and takes over whatever makes two runs of it differ: the
// clock, the dice, the sound, and how long it takes to fetch something. browser.ts puts it there.
import { NOW } from "./now.ts";

/** What the page is given to drive it with. */
export interface Stopwatch {
  /** Resolves once the game is there to be seen. Up to then no time passes. */
  ready: () => Promise<void>;
  /**
   * Lets the game run for so many milliseconds of its own time, a sixtieth of a second a frame and one frame
   * at least. Each waits for everything that was asked for before it, and none is drawn.
   */
  run: (ms: number) => Promise<void>;
  /** Runs one more frame, and draws it. */
  draw: () => Promise<void>;
}

const FRAME = 1000 / 60;
let frames = 0;
const time = (): number => frames * FRAME;

/** Puts something in place of what the page has, which is given what was there. */
function around<T, N extends keyof T>(target: T, name: N, make: (was: T[N]) => T[N]): void {
  target[name] = make(target[name]);
}

/** Once around the browser's own list of what to do, which is when whatever was promised has come. */
const breath = (): Promise<void> =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => resolve(), { once: true });
    port1.start();
    port2.postMessage(null);
  });

// The dice.
let dice = 1;
Math.random = () => {
  dice = (dice + 0x6d_2b_79_f5) | 0;
  let mixed = Math.imul(dice ^ (dice >>> 15), 1 | dice);
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
};

// The clock.
const now = (): number => Math.floor(NOW + time());
const RealDate = Date;
Object.assign(window, {
  Date: class extends RealDate {
    static override now = now;
    constructor(at?: number | string) {
      super(at ?? now());
    }
  },
});
performance.now = time;
Object.defineProperty(Event.prototype, "timeStamp", { get: time });

interface Timer {
  at: number;
  every: number | null;
  act: () => void;
}
const timers = new Map<number, Timer>();
let waiting = new Map<number, FrameRequestCallback>();
let given = 0;
const later = window.setTimeout.bind(window);
const setTimer =
  (repeats: boolean) =>
  (act: (...rest: ReadonlyArray<unknown>) => void, ms = 0, ...rest: ReadonlyArray<unknown>) => {
    given += 1;
    const every = repeats ? Math.max(1, ms) : null;
    timers.set(given, { at: time() + Math.max(0, ms), every, act: () => act(...rest) });
    return given;
  };
const drop = (id = 0): void => void timers.delete(id);
Object.assign(window, {
  setTimeout: setTimer(false),
  setInterval: setTimer(true),
  clearTimeout: drop,
  clearInterval: drop,
  requestAnimationFrame(act: FrameRequestCallback) {
    given += 1;
    waiting.set(given, act);
    return given;
  },
  cancelAnimationFrame: (id: number) => void waiting.delete(id),
});
function ring(): void {
  const due = [...timers].filter(([, { at }]) => at <= time());
  for (const [id, timer] of due.toSorted(([, a], [, b]) => a.at - b.at)) {
    if (!timers.has(id)) {
      continue;
    }
    if (timer.every === null) {
      timers.delete(id);
    } else {
      timer.at += timer.every;
    }
    timer.act();
  }
}
function frame(): void {
  const acts = waiting;
  waiting = new Map();
  for (const act of acts.values()) {
    act(time());
  }
}

// Whatever is on its way.
let coming = 0;
function wait<T>(promise: Promise<T>): Promise<T> {
  coming += 1;
  const here = (): void => void (coming -= 1);
  promise.then(here, here);
  return promise;
}
const arrived = (target: EventTarget, ...events: ReadonlyArray<string>): void =>
  void wait(
    new Promise<void>((resolve) => {
      for (const event of events) {
        target.addEventListener(event, () => resolve(), { once: true });
      }
    }),
  );
const settled = async (): Promise<void> => {
  do {
    await breath();
  } while (coming > 0);
};
const fetched = window.fetch.bind(window);
// With its body, so that reading it takes no time either.
window.fetch = (...asked) =>
  wait(
    fetched(...asked).then(async (response) => {
      const { status, statusText, headers } = response;
      return new Response(await response.arrayBuffer(), { status, statusText, headers });
    }),
  );
/** Stands for a picture that nobody has fetched yet. The browser fetches it by its address, in half the time. */
let pack: Promise<Record<string, string>> | null = null;
const pictures = new Map<Blob | MediaSource, string>();
window.XMLHttpRequest = class extends XMLHttpRequest {
  private url = "";
  override open(
    method: string,
    url: string | URL,
    waits = true,
    user?: string | null,
    password?: string | null,
  ): void {
    this.url = String(url);
    super.open(method, url, waits, user, password);
  }
  override send(body?: XMLHttpRequestBodyInit | Document | null): void {
    arrived(this, "loadend");
    if (this.responseType !== "blob" || !this.url.endsWith(".png")) {
      super.send(body);
      return;
    }
    const response = new Blob();

    Object.defineProperties(this, {
      status: { value: 200 },
      readyState: { value: XMLHttpRequest.DONE },
      response: { value: response },
    });
    pack ??= fetched("/pictures.json").then((r) => r.json());
    void pack.then((all) => {
      pictures.set(response, all[new URL(this.url, location.href).pathname] ?? this.url);
      this.dispatchEvent(new ProgressEvent("load"));
      this.dispatchEvent(new ProgressEvent("loadend"));
    });
  }
};
around(URL, "createObjectURL", (was) => (blob) => pictures.get(blob) ?? was.call(URL, blob));
const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
Object.defineProperty(HTMLImageElement.prototype, "src", {
  ...src,
  set(this: HTMLImageElement, to: string) {
    arrived(this, "load", "error");
    src?.set?.call(this, to);
  },
});

/** The sound: nobody hears it, and it ends when it would have. */
class Silence extends OfflineAudioContext {
  constructor() {
    super(2, 1, 44_100);
  }
  override get currentTime(): number {
    return time() / 1000;
  }
  override get state(): AudioContextState {
    return "running";
  }
  override resume = async (): Promise<void> => {};
  override suspend = async (): Promise<void> => {};
  close = async (): Promise<void> => {};
  override decodeAudioData(
    data: ArrayBuffer,
    done?: DecodeSuccessCallback | null,
    failed?: DecodeErrorCallback | null,
  ): Promise<AudioBuffer> {
    const buffer = wait(super.decodeAudioData(data));
    void buffer.then(done, failed ?? undefined);
    return buffer;
  }
  override createBufferSource(): AudioBufferSourceNode {
    const source = super.createBufferSource();
    let end = 0;
    const ends = (ms: number): void => {
      window.clearTimeout(end);
      end = window.setTimeout(() => source.dispatchEvent(new Event("ended")), Math.max(0, ms));
    };
    source.start = (when = 0, offset = 0, lasts = (source.buffer?.duration ?? 0) - offset) => {
      if (!source.loop) {
        ends(Math.max(0, when * 1000 - time()) + (lasts * 1000) / source.playbackRate.value);
      }
    };
    source.stop = (when = 0) => ends(when * 1000 - time());
    return source;
  }
}
Object.defineProperty(window, "AudioContext", { value: Silence });

/**
 * The drawing. In software it is nearly all that a frame costs, so only the last frame of a run is drawn. Of
 * more than a thousand pictures a screen shows about a hundred, so each is handed over when it is first drawn.
 */
type Gl = WebGLRenderingContext;
const gl = WebGLRenderingContext.prototype;
let drawn = false;
let unit: number = gl.TEXTURE0;
const bound = new Map<number, WebGLTexture | null>();
const stored = new Map<number, number | boolean>();
const late = new Map<WebGLTexture, { stored: typeof stored; upload: () => void }>();

around(
  gl,
  "activeTexture",
  (was) =>
    function (this: Gl, which) {
      unit = which;
      was.call(this, which);
    },
);
around(
  gl,
  "pixelStorei",
  (was) =>
    function (this: Gl, name, value) {
      stored.set(name, value);
      was.call(this, name, value);
    },
);
around(
  gl,
  "bindTexture",
  (was) =>
    function (this: Gl, target, texture) {
      bound.set(unit, texture);
      was.call(this, target, texture);
    },
);
around(
  gl,
  "texImage2D",
  (was) =>
    function (this: Gl, ...args: ReadonlyArray<unknown>) {
      const texture = bound.get(unit);
      // oxlint-disable-next-line quality/no-reflect-apply -- It has several lists of parameters, and this passes on any.
      const upload = (): void => void Reflect.apply(was, this, args);
      if (texture && String(args.at(-1)) === "[object HTMLImageElement]") {
        late.set(texture, { stored: new Map(stored), upload });
        return;
      }
      if (texture) {
        late.delete(texture);
      }
      upload();
    },
);
function handOver(on: Gl): void {
  const [then, before] = [unit, new Map(stored)];
  for (const [which, texture] of bound) {
    const picture = texture && late.get(texture);
    if (picture) {
      on.activeTexture(which);
      picture.stored.forEach((value, name) => on.pixelStorei(name, value));
      picture.upload();
      late.delete(texture);
    }
  }
  on.activeTexture(then);
  before.forEach((value, name) => on.pixelStorei(name, value));
}
around(
  gl,
  "clear",
  (was) =>
    function (this: Gl, mask) {
      if (drawn) {
        was.call(this, mask);
      }
    },
);
around(
  gl,
  "drawArrays",
  (was) =>
    function (this: Gl, ...args) {
      if (drawn) {
        handOver(this);
        was.apply(this, args);
      }
    },
);
around(
  gl,
  "drawElements",
  (was) =>
    function (this: Gl, ...args) {
      if (drawn) {
        handOver(this);
        was.apply(this, args);
      }
    },
);

const isReady = (): boolean => document.body?.dataset["ready"] === "true";
function load(): void {
  if (!isReady()) {
    ring();
    frame();
    later(load, 1);
  }
}
later(load, 0);

async function step(): Promise<void> {
  await settled();
  frames += 1;
  ring();
  frame();
}

window.stopwatch = {
  async ready() {
    while (!isReady()) {
      await breath();
    }
  },
  async run(ms) {
    for (let left = Math.max(1, Math.round(ms / FRAME)); left > 0; left--) {
      await step();
    }
    await settled();
  },
  async draw() {
    drawn = true;
    await step();
    drawn = false;
  },
};

declare global {
  interface Window {
    stopwatch: Stopwatch;
  }
}
