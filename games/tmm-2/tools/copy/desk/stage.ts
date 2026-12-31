import { before, hook } from "./hook.ts";
import type { Edits } from "./hook.ts";
import "../../pictures/stopwatch.ts";
import { GameScene } from "../../../src/scene.ts";
import { changed } from "../changed.ts";
import { rewrite } from "./data.ts";
import { Actor } from "./actor.ts";
import { look, printedOn, survey, textsOf } from "./look.ts";
import type { Seen } from "./look.ts";
import { act } from "./shots.ts";

/** What the desk asks the preview for. */
export interface Asked {
  /** Which moment of the game: "ask/taj-mahal". */
  shot: string;
  /** The piece that is being looked for, and what it says now. */
  id: string;
  text: string;
}

export interface Stage {
  /** Brings the game to a moment with these edits in it, draws it, and says where the words are. */
  show: (asked: Asked, edits: Edits) => Promise<Seen>;
  /** Brings the game to a moment, and says which pieces of the code are on the screen or explain something on it. */
  survey: (shot: string) => Promise<ReadonlyArray<string>>;
  /** Says where other words are on what it showed last. */
  still: (asked: Asked) => Promise<Seen>;
  /** Gives back the memory of the graphics card, before the page goes. The browser would keep it for a long time. */
  leave: () => void;
  /** Everything that is printed there now. */
  words: () => Promise<ReadonlyArray<string>>;
}

let made: (scene: GameScene) => void = () => {};
const first = new Promise<GameScene>((resolve) => {
  made = resolve;
});
before(GameScene.prototype, "create", (scene) => {
  // Whatever was said before the first scene is there is said only once.
  if (hook.atLoad.size === 0) {
    hook.atLoad = new Set(hook.said);
  }
  made(scene);
});
rewrite(hook.edits);

await import("../../../src/main.ts");
await window.stopwatch.ready();
const actor = new Actor(await first);

/** Brings the game to a moment with these edits in it, the same way each time. */
async function bring(asked: Asked, edits: Edits): Promise<number | null> {
  hook.edits = edits;
  rewrite(edits);
  window.stopwatch.again();
  return act(actor, asked);
}

/** What is still printed at a moment when a piece says something else. */
async function whateverItSays(asked: Asked, edits: Edits): Promise<ReadonlySet<string>> {
  const text = changed(asked.text);
  try {
    await bring({ ...asked, text }, { ...edits, [asked.id]: text });
    return new Set(printedOn(actor.scene));
  } catch {
    // The game cannot make sense of it, so nothing is known.
    return new Set();
  }
}

let last: Promise<unknown> = Promise.resolve();
window.stage = {
  leave() {
    const { canvas } = actor.scene.game;
    canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
    actor.scene.game.destroy(true);
    void window.stopwatch.run(20);
  },
  async survey(shot) {
    hook.said.clear();
    await act(actor, { shot, id: "", text: "" });
    return survey(actor.scene);
  },
  still: async (asked) => look(actor.scene, asked, null),
  words: async () => textsOf(actor.scene).map(({ text }) => text),
  show(asked, edits) {
    const next = last
      .catch(() => {})
      .then(async () => {
        let staysMs = await bring(asked, edits);
        await window.stopwatch.draw();
        const seen = look(actor.scene, asked, staysMs);
        if (!seen.unsure || asked.id === "" || hook.atLoad.has(asked.id)) {
          return seen;
        }
        const others = await whateverItSays(asked, edits);
        staysMs = await bring(asked, edits);
        await window.stopwatch.draw();
        return look(actor.scene, asked, staysMs, others);
      });
    last = next;
    return next;
  },
};

declare global {
  interface Window {
    stage?: Stage;
  }
}
