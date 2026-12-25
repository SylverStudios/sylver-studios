import { PALETTE } from "../art/art.ts";
import type { Tip } from "../content/tips.ts";
import type { GameState, Rates } from "../economy/economy.ts";
import { canAfford, nextDenomination } from "../economy/economy.ts";
import { shortMoney, tightMoney, tightRate } from "../economy/format.ts";
import { GameScene } from "../scenes/game.ts";
import achievements from "../mechanics/achievements/view.ts";
import statistics from "../mechanics/statistics/view.ts";
import visitors from "../mechanics/visitors/view.ts";
import { Session } from "../session.ts";
import { Views } from "../stage/views.ts";
import type { TableMap } from "../stage/stage.ts";
import { above, below, beside } from "../ui/guide.ts";
import type { Nudge, Spot } from "../ui/guide.ts";
import { Shop } from "../ui/shop.ts";
import type { ShopItem } from "../ui/shop.ts";
import { COUNT, PLAYED, ROWS } from "./balance.ts";
import { THINGS, thingOf } from "./facts.ts";
import { EraMap } from "./map.ts";
import {
  admired,
  canOrder,
  FINALE,
  gripOn,
  holdDown,
  isOpen,
  jobIn,
  letGo,
  nextIn,
  order,
  peeledOff,
  peeling,
  priceOf,
  slipCost,
  stopFor,
  tryState,
  works,
} from "./model.ts";
import type { Order } from "./model.ts";
import { inShop, preloadAway } from "./pictures.ts";
import { pileView } from "./pile-view.ts";
import { reading, warnUnsaved } from "./pile.ts";
import { scrapbook } from "./scrapbook.ts";
import type { Scrapbook } from "./scrapbook.ts";
import view from "./view.ts";
import { mapTip, paysNow, rateTip, rowTip, signTip } from "./words.ts";

const HOVERS = !matchMedia("(hover: none)").matches;
const VERB = HOVERS ? "CLICK" : "TAP";
const SAVE = "tmm2.away";
/** Enough to know what a click does. */
const CLICKS = 3;
/** How far off a state a finger may land, and how far off a thing, which is smaller. */
const FINGER = { state: 5, thing: 9 };

/** Saves from the seven-era game are about another country. */
class AwaySession extends Session {
  protected override accepts(state: GameState): boolean {
    return works.id in state.mechanics || state.lifetimeEarned === 0;
  }
}

const say = (at: Nudge["at"], says: string, afterMs: number, spot: Spot | null) => ({
  nudge: { at, says, afterMs },
  spot,
});

/** The game in which every purchase is a real thing that takes time to build, and may come with something to decide. */
export class AwayScene extends GameScene {
  protected readonly eras = PLAYED.map(({ id }) => id);
  private yard!: EraMap;
  private scrapbook!: Scrapbook;
  private built = 0;
  private topped: string | null = null;
  /** The mouse or finger that is holding a state down. */
  private hand: Phaser.Input.Pointer | null = null;

  override preload(): void {
    super.preload();
    if (!this.textures.exists("away/new-york")) {
      preloadAway(this);
    }
  }

  override create(): void {
    super.create();
    this.built = works.of(this.session.state).told;
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => this.touchMap(pointer));
  }

  protected override openSession(): Session {
    return new AwaySession(SAVE);
  }

  protected override makeMap(): TableMap {
    this.yard = new EraMap(this, this.look);
    return this.yard;
  }

  protected override makeShop(): Shop {
    return new Shop(this, this.audio, this.tips, this.session.state, [
      { id: "build", label: "BUILD", opens: "trust-fund-kid", empty: "" },
    ]);
  }

  protected override makeViews(): Views {
    const stage = this.stage();
    this.scrapbook = scrapbook(stage);
    return new Views(stage, {
      achievements,
      statistics,
      visitors,
      [works.id]: view,
      [reading.id]: pileView(this.scrapbook),
    });
  }

  protected override warnUnsaved(): void {
    this.session.act(warnUnsaved);
  }

  protected override sellThings(): void {
    ROWS.forEach(({ id, hotkey }, i) => this.sellRow(id, 20 + i, hotkey));
    this.sellRow(FINALE, 10);
  }

  override update(time: number, delta: number): void {
    const before = this.session.state;
    super.update(time, delta);
    const { state } = this.session;
    const { news, told } = works.of(state);
    if (told > this.built) {
      for (const { n, thing } of news) {
        if (n > this.built && thingOf(thing).row !== null) {
          this.finished(thing);
        }
      }
      this.built = told;
    }
    const last = admired(state);
    if (last && this.topped !== last.id) {
      this.finished(last.id);
      this.juice.flash(0xff_f2_b0, 0.6, 500);
      this.audio.play("mint-upgrade", 0.8);
      this.trump.cheer(2400);
    }
    this.topped = last?.id ?? null;
    this.watchCount(before);
    if (state.era !== before.era) {
      this.enterEra();
    }
  }

  protected override rent({ mechanics }: Rates): number {
    return mechanics[works.id] ?? 0;
  }

  protected override explainSign(): Tip {
    return signTip(this.session.state);
  }

  protected override explainRate(): Tip {
    return rateTip(this.session.state);
  }

  protected override explainMap(): Tip {
    const { pointed } = this.yard;
    return pointed ? mapTip(this.session.state, pointed.thing) : { title: "", body: "" };
  }

  protected override hint(): { nudge: Nudge; spot: Spot | null } | null {
    const { state } = this.session;
    if (state.era !== "trust-fund-kid" || works.of(state).open) {
      return null;
    }
    const him: Spot = { ...this.trump.chest, way: "up" };
    const upright = this.scale.height > this.scale.width;
    const button = (icon: string): Spot | null => {
      const way = this.shop.way("build", icon);
      return way && (upright ? below(way.at) : beside(way.at));
    };
    if (state.clicks < CLICKS) {
      return say("him", state.clicks === 0 ? `${VERB} YOURSELF` : "AGAIN", 700, him);
    }
    const { done } = works.of(state);
    if (done.length === 0) {
      return canOrder(state, "brooklyn")
        ? say("tenement", "BUILD IT", 600, button("brooklyn"))
        : null;
    }
    if (Object.keys(state.cabinet).length === 0 && canAfford(state, 1)) {
      const seat = this.cabinet.offer("fred-trump");
      return say("fred", "HIRE FATHER", 2500, seat && above(seat));
    }
    const mint = nextDenomination(state);
    if (state.mintTier === 0 && mint && canAfford(state, mint.price)) {
      return say("mint", "BIGGER MONEY", 3500, button("mint"));
    }
    return isOpen(state, FINALE) && canOrder(state, FINALE)
      ? say("signature", "MOVE UP IN LIFE", 4000, button(FINALE))
      : null;
  }

  /** Opens the scrapbook at a thing on the map. Otherwise it presses gold on a state that he lost, or puts his hand on one that is peeling. */
  private touchMap(pointer: Phaser.Input.Pointer): void {
    const at = { x: pointer.worldX, y: pointer.worldY };
    const card = this.floor.bounds;
    const behind =
      card &&
      at.x >= card.x &&
      at.x <= card.x + card.width &&
      at.y >= card.y &&
      at.y <= card.y + card.height;
    if (this.covered || behind || this.input.hitTestPointer(pointer).length > 0) {
      return;
    }
    const thing = this.yard.thingAt(at, pointer.wasTouch ? FINGER.thing : 0);
    if (thing && this.scrapbook.showThing(thing.id)) {
      return;
    }
    const name = this.yard.stateAt(at, pointer.wasTouch ? FINGER.state : 1);
    if (name === null) {
      return;
    }
    if (works.of(this.session.state).count) {
      if (this.session.act((state) => holdDown(state, name))) {
        this.hand = pointer;
        this.audio.play("build-thud", 0.5);
        const { rate } = works.of(this.session.state).count!;
        this.say(name, `-${tightMoney(rate * COUNT.costs)} A SECOND`, PALETTE.red);
      } else {
        this.audio.play("denied", 0.45);
        this.say(
          name,
          gripOn(this.session.state, name) > 0 ? "NO MONEY" : "IT WILL NOT STAY",
          PALETTE.red,
        );
      }
      return;
    }
    const cost = slipCost(this.session.state);
    if (!this.session.act(tryState)) {
      this.audio.play("denied", 0.45);
      return;
    }
    const spot = this.yard.slip(name, this.settings.now.reducedMotion);
    this.audio.play("bankruptcy/peel", 0.5);
    this.juice.words(spot.x, spot.y - 14, `IT SLIDES OFF: -${tightMoney(cost)}`, {
      font: "label",
      tint: 0xff_ff_ff,
      ms: 1500,
      rise: 20,
      as: "state",
    });
  }

  private say(name: string, words: string, tint: number): void {
    const { x, y } = this.yard.locate(name);
    this.juice.words(x, y - 16, words, { font: "label", tint, ms: 1500, rise: 18, as: "state" });
  }

  /** Whatever the count has just done: a state begins to go, slips out from under his hand, or is gone. */
  private watchCount(before: GameState): void {
    const { state } = this.session;
    const { count, left } = works.of(state);
    if (left && !works.of(before).left && state.era === before.era) {
      this.audio.play("bankruptcy/peel", 0.8);
      this.audio.play("whoosh", 0.8);
      this.audio.duck(4000);
      this.juice.shake(0.6);
    }
    if (!count) {
      this.hand = null;
      return;
    }
    if (this.hand && !this.hand.isDown) {
      this.hand = null;
      this.session.act(letGo);
    }
    const [was, now] = [peeling(before), peeling(state)];
    const { holding = null } = works.of(before).count ?? {};
    if (holding !== null && count.holding === null && this.hand) {
      this.hand = null;
      this.audio.play("bankruptcy/peel", 0.6);
      this.say(holding, gripOn(state, holding) > 0 ? "NO MONEY" : "IT LETS GO ANYWAY", PALETTE.red);
    }
    for (const name of COUNT.states) {
      if (now.includes(name) && !was.includes(name)) {
        this.audio.play("bankruptcy/peel", 0.5);
        this.say(name, `${name.toUpperCase()} IS PEELING`, PALETTE.gold);
      } else if (peeledOff(state, name) >= 1 && peeledOff(before, name) < 1) {
        this.audio.play("heat/gavel", 0.6);
        this.juice.shake(0.35);
        this.say(name, `${name.toUpperCase()} IS GONE`, PALETTE.red);
      }
    }
  }

  private sellRow(which: Order, place: number, key?: string): void {
    const item: ShopItem = {
      tab: "build",
      order: place,
      icon: which,
      smallIcon: "seal",
      buy: () => this.commission(which),
      face: (state) => {
        const next = nextIn(state, which);
        if (!next || !isOpen(state, which)) {
          return null;
        }
        const job = jobIn(state, which);
        const price = priceOf(state, next);
        const stop = stopFor(state, which);
        const pays = `+${tightRate(paysNow(state, next))}`;
        const detail =
          stop > 0
            ? `STOPPED: ${Math.ceil(stop)}S`
            : job
              ? admired(state) === next
                ? "FINISHED"
                : `READY IN ${Math.ceil(job.left)}S`
              : `${which === FINALE ? "NEXT ERA" : pays} ${next.seconds}S`;
        return {
          title: next.name,
          price: job ? "Paid" : shortMoney(price),
          detail,
          owned: this.rowOf(which),
          progress: job ? 1 - job.left / next.seconds : state.cash / price,
          ready: canOrder(state, which),
          frame: 0,
          picture: inShop(next.art),
        };
      },
      tips: {
        detail: () => {
          const { state } = this.session;
          const next = nextIn(state, which);
          return next ? rowTip(state, which, next) : { title: "", body: "" };
        },
      },
    };
    if (key !== undefined) {
      item.key = key;
    }
    this.shop.add(item);
  }

  /** How far along a row he is: "3/8". */
  private rowOf(which: Order): string {
    const all = THINGS.filter(({ row }) => row === which);
    const { done } = works.of(this.session.state);
    return all.length === 0
      ? ""
      : `${all.filter(({ id }) => done.includes(id)).length}/${all.length}`;
  }

  private commission(which: Order): boolean {
    const { state } = this.session;
    const next = nextIn(state, which);
    if (!next || !this.session.act((now) => order(now, which))) {
      return false;
    }
    this.audio.play("buy-property", 0.6);
    this.audio.play("whoosh", 0.35);
    this.audio.speak("buy");
    const { x, y } = this.yard.locate(next.at);
    this.juice.ring(x, y - 4, 30);
    return true;
  }

  /** The scaffolding comes down, and it starts to pay. */
  private finished(id: string): void {
    const thing = thingOf(id);
    if (thing.era !== this.look) {
      return;
    }
    const at = this.yard.finish(thing, this.settings.now.reducedMotion);
    this.audio.play("build-thud", 0.7);
    this.juice.shake(0.35);
    this.juice.ring(at.x, at.y - 4, 36);
    this.juice.burst(at.x, at.y - 6, {
      frame: this.session.state.mintTier,
      count: 7,
      power: 0.75,
    });
    const label = thing.name.toUpperCase();
    const half = label.length * 3.6;
    this.juice.words(Math.min(this.scale.width - half, Math.max(half, at.x)), at.y - 26, label, {
      font: "label",
      tint: PALETTE.gold,
      ms: 1500,
      rise: 24,
      as: "place",
    });
  }
}
