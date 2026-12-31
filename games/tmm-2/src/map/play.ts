import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { billOf } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { tightMoney } from "../economy/format.ts";
import { fightCost, nextFight, pickFight } from "../mechanics/second-term/model.ts";
import { COUNT, RETURN } from "../mechanics/works/balance.ts";
import {
  gripOn,
  holdDown,
  letGo,
  peeledOff,
  peeling,
  slipCost,
  tryState,
  turnedGold,
  works,
} from "../mechanics/works/model.ts";
import { thingOf } from "../mechanics/works/things.ts";
import type { Thing } from "../mechanics/works/things.ts";
import { upgradeFor } from "../mechanics/works/upgrades.ts";
import { grewTo } from "../mechanics/works/words.ts";
import type { Stage } from "../stage/stage.ts";
import { DROP } from "./map.ts";
import type { EraMap } from "./map.ts";

/** How far off a state a finger may land, and how far off a thing, which is smaller. */
const FINGER = { state: 5, thing: 9 };

interface Around {
  /** Whether something is covering the game. */
  covered: () => boolean;
  /** Opens the story of a thing. False if it has none. */
  story: (id: string, pointer: Phaser.Input.Pointer) => boolean;
}

/** What happens on the map: what he buys lands there and grows, he presses its states, and two elections are counted on it. */
export class MapPlay {
  private readonly stage: Stage;
  private readonly map: EraMap;
  private readonly covered: Around["covered"];
  private readonly story: Around["story"];
  /** The last piece of news that the screen has shown. */
  private told: number;
  /** The mouse or finger that is holding a state down. */
  private hand: Phaser.Input.Pointer | null = null;

  constructor(stage: Stage, { covered, story }: Around) {
    this.stage = stage;
    this.map = stage.map;
    this.covered = covered;
    this.story = story;
    this.told = works.of(stage.state).told;
  }

  /** Every frame. */
  update(before: GameState): void {
    const { news, told } = works.of(this.stage.state);
    const over: Array<Thing> = [];
    for (const { n, thing, what } of news) {
      if (n > this.told) {
        if (what === "bought") {
          this.landed(thingOf(thing));
        } else if (what === "more" || what === "upgraded") {
          this.grew(thingOf(thing), what === "upgraded");
        } else {
          over.push(thingOf(thing));
        }
      }
    }
    this.paidOut(over);
    this.told = told;
    this.watchCount(before);
  }

  /** Opens the story of a thing on the map. Otherwise it presses gold on a state that he lost, or puts his hand on one that is peeling. */
  press(pointer: Phaser.Input.Pointer): void {
    const at = { x: pointer.worldX, y: pointer.worldY };
    const card = this.stage.floor.bounds;
    const behind =
      card &&
      at.x >= card.x &&
      at.x <= card.x + card.width &&
      at.y >= card.y &&
      at.y <= card.y + card.height;
    // A press that has just closed a page was for that page, and until the next frame the floor is still closed.
    const { floor, scene } = this.stage;
    if (
      this.covered() ||
      floor.closed ||
      behind ||
      scene.input.hitTestPointer(pointer).length > 0
    ) {
      return;
    }
    if (this.map.daredAt(at, pointer.wasTouch ? FINGER.state : 1) !== null) {
      this.pickFight();
      return;
    }
    const thing = this.map.thingAt(at, pointer.wasTouch ? FINGER.thing : 0);
    if (thing && this.story(thing.id, pointer)) {
      return;
    }
    const name = this.map.stateAt(at, pointer.wasTouch ? FINGER.state : 1);
    if (name === null) {
      return;
    }
    if (works.of(this.stage.state).count) {
      if (this.stage.act((state) => holdDown(state, name))) {
        this.hand = pointer;
        this.stage.audio.play("build-thud", 0.5);
        const { rate } = works.of(this.stage.state).count!;
        this.say(name, `-${tightMoney(rate * COUNT.costs)} A SECOND`, PALETTE.red);
      } else {
        this.stage.audio.play("denied", 0.45);
        this.say(
          name,
          gripOn(this.stage.state, name) > 0 ? "NO MONEY" : "IT WILL NOT STAY",
          PALETTE.red,
        );
      }
      return;
    }
    const cost = slipCost(this.stage.state);
    if (!this.stage.act(tryState)) {
      this.stage.audio.play("denied", 0.45);
      return;
    }
    const spot = this.map.slip(name, this.stage.settings.reducedMotion);
    this.stage.audio.play("works/peel", 0.5);
    this.stage.juice.words(spot.x, spot.y - 14, `IT SLIDES OFF: -${tightMoney(cost)}`, {
      font: "label",
      tint: 0xff_ff_ff,
      ms: 1500,
      rise: 20,
      as: "state",
    });
  }

  private pickFight(): void {
    const { state } = this.stage;
    const name = nextFight(state)?.state;
    const cost = fightCost(state);
    if (name === undefined || !this.stage.act(pickFight)) {
      this.stage.audio.play("denied", 0.45);
      return;
    }
    const calm = this.stage.settings.reducedMotion;
    const { x, y } = this.map.gild(name, calm);
    this.stage.audio.play("works/gavel", 0.5);
    this.stage.audio.play("mint-upgrade", 0.4);
    this.stage.juice.shake(0.3);
    this.stage.juice.ring(x, y, 44);
    this.say(name, `-${tightMoney(cost)}`, PALETTE.red);
  }

  private say(name: string, words: string, tint: number): void {
    const { x, y } = this.map.locate(name);
    this.stage.juice.words(x, y - 16, words, {
      font: "label",
      tint,
      ms: 1500,
      rise: 18,
      as: "state",
    });
  }

  /** Whatever the count has just done: a state begins to go, slips out from under his hand, or is gone. */
  private watchCount(before: GameState): void {
    const { state } = this.stage;
    const { count, left } = works.of(state);
    for (const name of RETURN.states) {
      if (turnedGold(state, name) > 0 && turnedGold(before, name) === 0) {
        this.stage.audio.play("mint-upgrade", 0.45);
        this.stage.juice.shake(0.25);
        this.say(name, name.toUpperCase(), PALETTE.gold);
      }
    }
    if (left && !works.of(before).left && state.era === before.era) {
      this.stage.audio.play("works/peel", 0.8);
      this.stage.audio.play("whoosh", 0.8);
      this.stage.audio.duck(4000);
      this.stage.juice.shake(0.6);
    }
    if (!count) {
      this.hand = null;
      return;
    }
    if (this.hand && !this.hand.isDown) {
      this.hand = null;
      this.stage.note(letGo);
    }
    const [was, now] = [peeling(before), peeling(state)];
    const { holding = null } = works.of(before).count ?? {};
    if (holding !== null && count.holding === null && this.hand) {
      this.hand = null;
      this.stage.audio.play("works/peel", 0.6);
      this.say(holding, gripOn(state, holding) > 0 ? "NO MONEY" : "IT LETS GO ANYWAY", PALETTE.red);
    }
    for (const name of COUNT.states) {
      if (now.includes(name) && !was.includes(name)) {
        this.stage.audio.play("works/peel", 0.5);
        this.say(name, `${name.toUpperCase()} IS PEELING`, PALETTE.gold);
      } else if (peeledOff(state, name) >= 1 && peeledOff(before, name) < 1) {
        this.stage.audio.play("works/gavel", 0.6);
        this.stage.juice.shake(0.35);
        this.say(name, `${name.toUpperCase()} IS GONE`, PALETTE.red);
      }
    }
  }

  /** There is more of it now, or it has its upgrade. */
  private grew(thing: Thing, upgraded: boolean): void {
    if (thing.era !== this.stage.look) {
      return;
    }
    const calm = this.stage.settings.reducedMotion;
    const at = this.map.grow(thing, calm);
    this.stage.juice.ring(at.x, at.y - 6, upgraded ? 60 : 26);
    if (upgraded) {
      this.stage.audio.play("mint-upgrade", 0.6);
      this.stage.juice.shake(0.3);
      this.stage.juice.burst(at.x, at.y - 6, {
        frame: billOf(this.stage.state),
        count: 14,
        power: 0.9,
      });
      this.announce(at, (upgradeFor(thing.id)?.name ?? "").toUpperCase(), PALETTE.gold);
    } else {
      this.announce(at, grewTo(this.stage.state, thing), PALETTE.gold);
    }
  }

  /** It lands on the map, and it pays from now on. */
  private landed(thing: Thing): void {
    if (thing.era !== this.stage.look) {
      return;
    }
    const calm = this.stage.settings.reducedMotion;
    const at = this.map.land(thing, calm);
    this.stage.scene.time.delayedCall(calm ? 0 : DROP.ms, () => {
      this.stage.audio.play("build-thud", 0.7);
      this.stage.juice.shake(0.35);
      this.stage.juice.ring(at.x, at.y - 4, 36);
      this.stage.juice.burst(at.x, at.y - 6, {
        frame: billOf(this.stage.state),
        count: 7,
        power: 0.75,
      });
      if (thing.kind === "finale") {
        this.stage.juice.flash(0xff_f2_b0, 0.6, 500);
        this.stage.audio.play("mint-upgrade", 0.8);
        this.stage.trump.cheer(2400);
      }
    });
  }

  /** A stunt is over, and here is what it brought. Those that ended while nobody was looking are paid together. */
  private paidOut(over: ReadonlyArray<Thing>): void {
    const last = over.at(-1);
    if (!last) {
      return;
    }
    const { era, at, name } = last;
    const { till } = this.stage;
    const spot = era === this.stage.look ? this.map.locate(at) : till;
    this.stage.audio.play("withdrawal", 0.6);
    this.stage.juice.ring(spot.x, spot.y - 4, 50);
    this.stage.juice.burst(spot.x, spot.y - 6, {
      frame: billOf(this.stage.state),
      count: 24,
      power: 1.1,
      target: till,
    });
    const what = over.length > 1 ? "ALL TOGETHER" : name.toUpperCase();
    const paid = over.reduce((sum, { lump }) => sum + lump, 0);
    this.announce(spot, `${what}: +${tightMoney(paid)}`, PALETTE.green);
  }

  /** Words over a place on the map, kept on the screen. */
  private announce({ x, y }: { x: number; y: number }, words: string, tint: number): void {
    const half = words.length * 3.6;
    this.stage.juice.words(
      Math.min(this.stage.scene.scale.width - half, Math.max(half, x)),
      y - 26,
      words,
      {
        font: "label",
        tint,
        ms: 1500,
        rise: 24,
        as: "place",
      },
    );
  }
}
