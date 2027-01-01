import type Phaser from "phaser";
import { createGame } from "../../../src/economy/economy.ts";
import type { GameState } from "../../../src/economy/economy.ts";
import { deserialize } from "../../../src/economy/save.ts";
import type { Rect } from "../../../src/layout.ts";
import { reading } from "../../../src/mechanics/reading/model.ts";
import { rowsOf } from "../../../src/mechanics/works/offers.ts";
import { groupsOf, thingOf } from "../../../src/mechanics/works/things.ts";
import type { GameScene } from "../../../src/scene.ts";
import type { TipSpot } from "../../../src/ui/tips.ts";
import { NOW } from "../../pictures/now.ts";
import type { Save } from "../../pictures/staging.ts";
import { hook } from "./hook.ts";
import { hasWords, isA, textsOf } from "./look.ts";

/** Plays the game to a moment, by its own rules and with its own hands. */
export class Actor {
  readonly scene: GameScene;

  constructor(scene: GameScene) {
    this.scene = scene;
  }

  get state(): GameState {
    return this.scene["session"].state;
  }

  /** Changes the game without a press. */
  put(change: (state: GameState) => GameState): void {
    this.scene["session"].note(change);
  }

  async play(seconds: number): Promise<void> {
    await window.stopwatch.run(seconds * 1000);
  }

  /** Starts from a save, with the letter that opens the game put away unless it is what is looked at. */
  async begin(save: Save | null, letter: "away" | "stays" = "away"): Promise<void> {
    const { scene } = this;
    // The mouse is nowhere, so that nothing under it explains itself.
    const { canvas } = scene.game;
    canvas.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    scene.input.mousePointer.isDown = false;
    // Nobody has put a game of his own aside yet.
    localStorage.removeItem("tmm2.game.own");
    const { session } = { session: scene["session"] };
    const raw = save && JSON.stringify({ version: 1, savedAt: NOW, state: save });
    const state = raw === null ? createGame() : deserialize(raw)?.state;
    if (!state) {
      throw new Error("The game cannot read the save that this starts from.");
    }
    // Once the last scene has stopped, so that nothing on it has to show a game it was not made for.
    scene.events.once("shutdown", () => (session.state = state));
    scene.scene.restart();
    session["displaced"] = false;
    await this.play(0.05);
    if (letter === "away") {
      scene["letter"].dismiss();
      if (scene["curtain"].open) {
        await this.play(1);
        scene["curtain"].skip();
      }
      await this.play(0.3);
    }
  }

  /** Says that something has just happened. */
  async tell(id: string, paid = 0): Promise<void> {
    this.put((state) => {
      const n = reading.of(state).told + 1;
      return reading.put(state, { news: [{ id, paid, n }], told: n });
    });
    await this.play(0.4);
  }

  /** Brings the row of a thing into sight, on whichever tab of the shop it is. */
  async bring(which: string): Promise<void> {
    const { group } = thingOf(which);
    const tab = groupsOf(this.state.era).indexOf(group);
    const row = rowsOf(this.state, group).findIndex(({ thing }) => thing.id === which);
    const shop = this.scene["shop"];
    if (shop.tab !== tab) {
      shop["show"](tab);
    }
    shop.bring(tab, row);
    await this.play(0.6);
  }

  /** Presses a point of the game with the mouse. */
  async press(x: number, y: number): Promise<void> {
    const { canvas, scale } = this.scene.game;
    const box = canvas.getBoundingClientRect();
    const at = {
      clientX: box.x + (x * box.width) / scale.width,
      clientY: box.y + (y * box.height) / scale.height,
      bubbles: true,
      button: 0,
    };
    canvas.dispatchEvent(new MouseEvent("mouseover", at));
    canvas.dispatchEvent(new MouseEvent("mousemove", at));
    canvas.dispatchEvent(new MouseEvent("mousedown", { ...at, buttons: 1 }));
    await this.play(0.02);
    canvas.dispatchEvent(new MouseEvent("mouseup", at));
    await this.play(0.02);
    this.scene.input.mousePointer.isDown = false;
  }

  /** Presses the first thing that says this. */
  async pressWords(words: string): Promise<boolean> {
    const found = textsOf(this.scene).find(({ text }) => text.trim() === words);
    if (found) {
      await this.press(found.rect.x + found.rect.width / 2, found.rect.y + found.rect.height / 2);
    }
    return found !== undefined;
  }

  /** Opens the story of what has just happened. */
  async more(): Promise<void> {
    // The last of what each one says is where it is. A name before that may have spaces in it.
    const at = /@(-?[\d.]+),(-?[\d.]+)(?= |$)/.exec(document.body.dataset["moments"] ?? "");
    const [x = 0, y = 0] = at?.slice(1).map(Number) ?? [];
    if (!at) {
      throw new Error("What happened has no story to open.");
    }
    await this.press(x, y);
    await this.play(0.2);
  }

  /** Asks whatever on the screen explains itself with this piece, as the mouse or a finger would. */
  async ask(id: string, text: string): Promise<boolean> {
    if (id === "") {
      return false;
    }
    const { tips } = { tips: this.scene["tips"] };
    const spots: ReadonlyArray<TipSpot> = tips["spots"];
    /** Two if it says this and has the words, one if it has the words. What it works out and leaves out counts for nothing. */
    const says = (spot: TipSpot): number => {
      hook.said.clear();
      const { title, body, running } = spot.tip();
      const all = [title, body, running?.amount, running?.left, running?.from].join(" ");
      return hasWords(all, text) ? (hook.said.has(id) ? 2 : 1) : 0;
    };
    const [spot] = spots
      .flatMap((each) => (!each.find && each.bounds() ? [[each, says(each)] as const] : []))
      .filter(([, how]) => how > 0)
      .toSorted(([, a], [, b]) => b - a)
      .map(([each]) => each);
    if (!spot) {
      return false;
    }
    tips.enabled = true;
    tips.tell(spot);
    await this.play(0.3);
    return true;
  }

  /** Looks for a thing by its picture. */
  imageOf(texture: string, frame: number): Rect | null {
    let found: Rect | null = null;
    const visit = (list: ReadonlyArray<Phaser.GameObjects.GameObject>): void => {
      for (const each of list) {
        if ("list" in each && Array.isArray(each.list)) {
          visit(each.list);
        } else if (isA(each, "Image", "Sprite")) {
          const image = each;
          if (image.texture.key === texture && Number(image.frame.name) === frame) {
            const { tx, ty } = image.getWorldTransformMatrix();
            found ??= { x: tx, y: ty, width: 0, height: 0 };
          }
        }
      }
    };
    visit(this.scene.children.list);
    return found;
  }
}
