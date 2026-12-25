import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { keepSounding } from "./phone.ts";

class Context extends EventTarget {
  state: AudioContextState = "suspended";
  refuses = false;

  async resume(): Promise<void> {
    if (this.refuses) {
      throw new DOMException("Failed to start the audio device", "InvalidStateError");
    }
    this.turn("running");
  }

  async suspend(): Promise<void> {
    this.turn("suspended");
  }

  turn(state: AudioContextState): void {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

const session = { type: "auto" };
const page = Object.assign(new EventTarget(), { hidden: false });
let context: Context;
let audible: boolean;
let stop: () => void;

const press = (): boolean => window.dispatchEvent(new Event("touchend"));
const hide = (hidden: boolean): void => {
  page.hidden = hidden;
  page.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", page);
  vi.stubGlobal("navigator", { audioSession: session });
  page.hidden = false;
  audible = true;
  context = new Context();
  stop = keepSounding(context, () => audible);
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

test("a press starts the sound, however often the phone has refused or stopped it", async () => {
  context.refuses = true;
  press();
  await Promise.resolve();
  expect(context.state).toBe("suspended");
  context.refuses = false;
  press();
  expect(context.state).toBe("running");
  context.turn("interrupted");
  press();
  expect(context.state).toBe("running");
});

test("nothing sounds while the page is hidden, even if something starts it", () => {
  press();
  hide(true);
  expect(context.state).toBe("suspended");
  context.turn("running");
  expect(context.state).toBe("suspended");
});

test("plays as a film does only while there is something to hear and somebody there", () => {
  expect(session.type).toBe("playback");
  hide(true);
  expect(session.type).toBe("auto");
  hide(false);
  expect(session.type).toBe("playback");
  audible = false;
  press();
  expect(session.type).toBe("auto");
});
