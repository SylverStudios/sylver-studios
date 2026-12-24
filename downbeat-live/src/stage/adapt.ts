import type { CoreEvent, CreateStage, Key, View } from "../contract.ts";
import { createStage as createKit } from "./stage.js";

/**
 * The stage art still speaks the last contract (two hands and a lit player). This translates for it until
 * it has its own poses for guard, bang and heavy.
 */
const hand = (key: Key, mode: string) =>
  key === "guard" || (key === "light" && mode === "guard") ? "w" : "q";

function oldView(view: View) {
  const { crash, phrase, solo } = view;
  return {
    ...view,
    mode: view.mode === "solo" ? "solo" : view.mode,
    hold: { tank: 0, archer: 0, healer: 0 },
    closed: { q: view.closed.light, w: null },
    flow: { ...view.flow, solo: solo.playing ? "playing" : "none" },
    phrase: {
      ...phrase,
      light: null,
      offer: null,
      fill: null,
      crash: phrase.crash && { ...phrase.crash, last: false },
    },
    crash: crash && { ...crash, last: false },
  };
}

export const createStage: CreateStage = async (options) => {
  const kit = await createKit(options);
  let soloing = false;
  const send = (event: unknown, view: View) => kit.event(event, oldView(view));
  return {
    get view() {
      return kit.view;
    },
    resize: (layout) => kit.resize(layout),
    configure: (next) => kit.configure(next),
    reset(view) {
      soloing = Boolean(view.solo.playing);
      kit.reset(oldView(view));
    },
    event(event: CoreEvent, view: View) {
      if (event.type === "armed") {
        const move = event.key === "heavy" || event.move === "solo" ? "fill" : event.move;
        send({ ...event, key: hand(event.key, event.mode), move }, view);
      } else if (event.type === "hit") {
        if (event.actor === "tank") {
          const move = event.key === "heavy" ? "fill" : event.mode === "solo" ? "solo" : event.move;
          send({ ...event, key: hand(event.key, event.mode), move }, { ...view, mode: event.mode });
        } else {
          send(event, view);
        }
      } else if (event.type === "miss") {
        send({ ...event, key: hand(event.key, view.mode) }, view);
      } else if (event.type === "stray") {
        send({ ...event, key: event.key === "guard" ? "w" : "q" }, view);
      } else if (event.type === "combo") {
        if (event.combo === "solo") {
          soloing = true;
          send({ ...event, type: "fill", kind: "solo" }, view);
        }
        send({ ...event, type: "groove" }, view);
      } else if (event.type === "bar") {
        if (soloing && !view.solo.playing) {
          soloing = false;
          send({ ...event, type: "payoff", kind: "solo", damage: 0, held: [] }, view);
        }
      } else if (event.type === "clean" && event.combo === "solo") {
        send({ ...event, type: "payoff", kind: "solo", held: ["tank", "healer", "archer"] }, view);
      } else if (event.type === "crash") {
        send({ ...event, last: false }, view);
      } else if (event.type === "impact") {
        send({ ...event, why: event.why === "solo" ? "filling" : "missed" }, view);
      } else if (event.type === "solo") {
        send({ ...event, type: "flow", tier: view.flow.tier, up: true }, view);
      } else {
        send(event, view);
      }
    },
    update: (view, dt) => kit.update(oldView(view), dt),
    anchor: (name) => kit.anchor(name),
    get bossBar() {
      return kit.bossBar;
    },
    destroy: () => kit.destroy(),
  };
};
