import { before, hook } from "./hook.ts";
import type { Edits } from "./hook.ts";
import "../../pictures/stopwatch.ts";
import { GameScene } from "../../../src/scene.ts";
import { changed } from "../changed.ts";
import { canChange, rewrite } from "./data.ts";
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
  /** What is printed there whatever the piece says, and so is not about it. */
  others?: ReadonlySet<string>;
}

export interface Stage {
  /** Brings the game to a moment with these edits in it, draws it, and says where the words are. */
  show: (asked: Asked, edits: Edits) => Promise<Seen>;
  /** Brings the game to a moment, and says which pieces of the code are on the screen or explain something on it. */
  survey: (shot: string) => Promise<ReadonlyArray<string>>;
  /** Says where other words are on what it showed last. */
  still: (asked: Asked) => Promise<Seen>;
  /** Looks for many pieces at one moment, which takes a fraction of the time of one after another. */
  check: (shot: string, pieces: ReadonlyArray<Omit<Asked, "shot">>) => Promise<ReadonlyArray<Seen>>;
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

/** What is still printed at a moment when these pieces say something else. */
async function whateverTheySay(
  shot: string,
  pieces: ReadonlyArray<Omit<Asked, "shot">>,
  edits: Edits,
): Promise<ReadonlySet<string>> {
  // What is said once would only change if the page loaded again.
  const now = pieces.flatMap(({ id, text }) =>
    canChange(id) && !hook.atLoad.has(id) ? [{ id, text: changed(text) }] : [],
  );
  const [one] = now;
  if (!one) {
    return new Set();
  }
  try {
    const others = Object.fromEntries(now.map(({ id, text }) => [id, text]));
    await bring({ shot, ...one }, { ...edits, ...others });
    return new Set(printedOn(actor.scene));
  } catch {
    // The game cannot make sense of it, so nothing is known.
    return new Set();
  }
}

/** The last answer to that, because he types many versions of one piece in a row. */
let known: { key: string; others: ReadonlySet<string> } | null = null;

/** Brings the game to a moment, draws it, and looks for the words. The same words about something else do not count. */
async function show(asked: Asked, edits: Edits): Promise<Seen> {
  const { [asked.id]: _, ...rest } = edits;
  const key = JSON.stringify([asked.shot, asked.id, rest]);
  const others =
    known?.key === key ? known.others : await whateverTheySay(asked.shot, [asked], edits);
  known = { key, others };
  const mine = { ...asked, others };
  const staysMs = await bring(mine, edits);
  await window.stopwatch.draw();
  return look(actor.scene, mine, staysMs);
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
    const next = last.catch(() => {}).then(() => show(asked, edits));
    last = next;
    return next;
  },
  async check(shot, pieces) {
    const all: Array<Seen> = [];
    const others = await whateverTheySay(shot, pieces, {});
    const about = ({ id }: { id: string }) =>
      canChange(id) && !hook.atLoad.has(id) ? { others } : {};
    await bring({ shot, ...pieces[0]!, ...about(pieces[0]!) }, {});
    await window.stopwatch.draw();
    all.push(...pieces.map((each) => look(actor.scene, { shot, ...each, ...about(each) }, null)));
    for (const [i, each] of pieces.entries()) {
      if (all[i]!.places.length === 0) {
        all[i] = await show({ shot, ...each }, {});
      }
    }
    return all;
  },
};

declare global {
  interface Window {
    stage?: Stage;
  }
}
