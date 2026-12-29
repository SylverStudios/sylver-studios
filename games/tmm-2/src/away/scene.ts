import { PALETTE } from "../art/art.ts";
import { SHOP_KEYS } from "../content/keys.ts";
import { TRANSITIONS } from "../content/story.ts";
import type { Tip } from "../content/tips.ts";
import type { GameState, Rates } from "../economy/economy.ts";
import { canAfford, cronyOf, nextDenomination } from "../economy/economy.ts";
import { reached } from "../economy/eras.ts";
import { shortMoney, tightMoney } from "../economy/format.ts";
import { layout } from "../layout.ts";
import type { Rect } from "../layout.ts";
import { GameScene } from "../scenes/game.ts";
import achievements from "../mechanics/achievements/view.ts";
import posting from "../mechanics/posting/view.ts";
import { isReady, posting as his } from "../mechanics/posting/model.ts";
import { phoneSpot } from "../mechanics/posting/spot.ts";
import statistics from "../mechanics/statistics/view.ts";
import visitors from "../mechanics/visitors/view.ts";
import { Session } from "../session.ts";
import { Views } from "../stage/views.ts";
import type { TableMap } from "../stage/stage.ts";
import { above, after, below, besideRow } from "../ui/guide.ts";
import type { Nudge, Spot } from "../ui/guide.ts";
import { Shop } from "../ui/shop.ts";
import type { ListId } from "../ui/shop.ts";
import type { ButtonFace, ShopButton } from "../ui/button.ts";
import { COUNT, PLAYED, RETURN } from "./balance.ts";
import { thingOf } from "./facts.ts";
import type { Thing } from "./facts.ts";
import { DROP, EraMap } from "./map.ts";
import {
  isHeld,
  canBuy,
  forSale,
  gripOn,
  hiddenOf,
  holdDown,
  letGo,
  peeledOff,
  peeling,
  stakeIn,
  slipCost,
  tryState,
  turnedGold,
  works,
} from "./model.ts";
import { inShop, preloadAway } from "./pictures.ts";
import { cronies } from "../mechanics/cronies/model.ts";
import { arrivals } from "./arrivals.ts";
import { moments } from "./moments-view.ts";
import type { Moments } from "./moments-view.ts";
import { openEras } from "./switch-eras.ts";
import { buildRows, lesson, moreOffers, newOffers, take } from "./offers.ts";
import type { Mystery, Offer } from "./offers.ts";
import { upgradeFor } from "./upgrades.ts";
import { learnToHold, reading, warnUnsaved } from "./receipts.ts";
import { receipts } from "./book.ts";
import { fightCost, nextFight, pickFight } from "./second-term/model.ts";
import { secondTerm } from "./second-term/slot.ts";
import secondTermView from "./second-term/view.ts";
import { furniture } from "./second-term/room.ts";
import { spokenOn } from "./spoken.ts";
import view from "./view.ts";
import {
  fameLine,
  fameTip,
  mapTip,
  offers,
  offersBriefly,
  adds,
  addsBriefly,
  grewTo,
  moreTip,
  MORE,
  MORE_TIP,
  mysteryTip,
  BUILD,
  ONCE,
  priceBriefly,
  ONCE_TIP,
  rateTip,
  shopTip,
  signTip,
} from "./words.ts";

const HOVERS = !matchMedia("(hover: none)").matches;
const VERB = HOVERS ? "CLICK" : "TAP";
const SAVE = "tmm2.away";
/** Enough to know what a click does. */
const CLICKS = 3;
/** Milliseconds without spending anything, with money for more of what he has, before he is shown where it goes. */
const DITHERS = 8000;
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

/** The game in which every purchase is a real thing, and may come with something to decide. */
export class AwayScene extends GameScene {
  protected readonly eras = PLAYED.map(({ id }) => id);
  private yard!: EraMap;
  private moments!: Moments;
  /** The last piece of news that the screen has shown. */
  private told = 0;
  /** What he can build, cheapest first. */
  private lots: ReadonlyArray<ShopButton> = [];
  /** What he has, and can put more into. */
  private more: ReadonlyArray<ShopButton> = [];
  /** What ends the era: still hidden, or for sale since a moment ago with nobody having seen it yet. */
  private last: "hidden" | "due" | null = null;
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
    this.juice.keepRightOf = () => this.phoneAt();
    this.told = works.of(this.session.state).told;
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => this.touchMap(pointer));
  }

  protected override openSession(): Session {
    return new AwaySession(SAVE);
  }

  protected override readonly switchEras = PLAYTEST
    ? (): void =>
        openEras(this.session, {
          chosen: (era) => {
            if (era !== "trust-fund-kid") {
              this.audio.prepare(TRANSITIONS[era].voice);
            }
          },
          jumped: () => this.arrive(),
          returned: () => this.scene.restart(),
        })
    : null;

  protected override makeMap(): TableMap {
    this.yard = new EraMap(this, this.look);
    return this.yard;
  }

  protected override makeShop(): Shop {
    return new Shop(this, this.audio, this.tips, this.session.state, {
      lists: {
        build: { label: BUILD },
        more: {
          label: MORE,
          tip: () => MORE_TIP,
          count: (state) => moreOffers(state).length,
        },
        once: { label: ONCE, tip: () => ONCE_TIP },
      },
      empty: "NONE FOR NOW",
      lesson: () => {
        const { state } = this.session;
        return !HOVERS && !isHeld(state) && !reading.of(state).held;
      },
    });
  }

  protected override makeViews(): Views {
    const stage = this.stage();
    receipts(stage);
    this.moments = moments(stage, (place, which) => {
      switch (place) {
        case "thing":
          return this.yard.boundsOf(which);
        case "crony":
          return this.lineup.boundsOf(which);
        case "state":
          return { ...this.yard.locate(which), width: 0, height: 0 };
        case "crossing":
          return { ...stage.crossed, width: 0, height: 0 };
        default:
          return null;
      }
    });
    return new Views(stage, {
      achievements,
      statistics,
      visitors,
      posting,
      [works.id]: view,
      [secondTerm.id]: secondTermView,
      [cronies.id]: arrivals,
      [reading.id]: () => this.moments.view,
    });
  }

  protected override warnUnsaved(): void {
    this.session.note(warnUnsaved);
  }

  protected override sellThings(): void {
    this.lots = this.sell("build");
    this.more = this.sell("more");
    this.sell("once");
  }

  override update(time: number, delta: number): void {
    const before = this.session.state;
    super.update(time, delta);
    const { state } = this.session;
    const { news, told } = works.of(state);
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
    this.unveil();
    for (const { x, y } of this.room.furnish(furniture(state), this.look === state.era)) {
      this.juice.ring(x, y, 30, PALETTE.gold);
      this.juice.burst(x, y, { frame: state.mintTier, count: 5, power: 0.5 });
    }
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

  protected override fame(): string {
    return fameLine(this.session.state);
  }

  protected override explainFame(): Tip {
    return fameTip(this.session.state);
  }

  protected override explainMap(): Tip {
    const { pointed } = this.yard;
    return pointed ? mapTip(this.session.state, pointed.thing) : { title: "", body: "" };
  }

  protected override hint(): { nudge: Nudge; spot: Spot | null } | null {
    const { state } = this.session;
    if (works.of(state).open) {
      return null;
    }
    if (isReady(state) && his.of(state).posts === 0) {
      const phone = this.phoneAt();
      return phone && say("phone", "POST IT", 500, below(phone));
    }
    const him: Spot = { ...this.trump.chest, way: "up" };
    const upright = this.scale.height > this.scale.width;
    const point = (button: ShopButton | undefined): Spot | null => {
      const way = this.shop.way(button);
      if (!way || !upright) {
        return way && besideRow(way, this.lineup.crowd);
      }
      if (way.to === "tab") {
        return { ...after(way.at, this.trump.tie), frame: way.at, silent: true };
      }
      // Beside what he has are his phone, his face and his hands, so nothing but the row lights up.
      const spot = after(way.at, this.trump.tie);
      return way.under ? { ...spot, frame: way.at, silent: true } : spot;
    };
    const [lot] = this.lots;
    const [next] = forSale(state, "build");
    const ready = next !== undefined && canBuy(state, next);
    const { done, more, told } = works.of(state);
    const all = moreOffers(state);
    const { first, sight } = this.shop;
    // One that is in sight if any of those will do, or else the list moves. On the other tab it is the tab that lights up.
    const near = sight && lesson(state, all.slice(sight.from, sight.to));
    const row = near === null ? lesson(state, all) : sight!.from + near;
    const upgrade = (afterMs: number) => {
      if (row === null) {
        return null;
      }
      // It waits all over again whenever he has spent something.
      const spent = [told, state.mintTier, Object.keys(state.cronies).length].join();
      const button = near !== null ? this.more[row - first] : sight ? undefined : this.more[0];
      const { nudge, spot } = say(`more ${spent}`, "OR MORE OF THIS", afterMs, point(button));
      return { nudge: { ...nudge, bring: () => this.shop.bring("more", row) }, spot };
    };
    if (state.era !== "trust-fund-kid") {
      return ready && next.kind === "finale" ? null : upgrade(DITHERS);
    }
    if (state.clicks < CLICKS) {
      return say("him", state.clicks === 0 ? `${VERB} YOURSELF` : "AGAIN", 700, him);
    }
    if (done.length === 0) {
      return ready ? say("tenement", "BUILD IT", 600, point(lot)) : null;
    }
    if (Object.keys(state.cronies).length === 0 && canAfford(state, 1)) {
      const tag = this.lineup.offer("fred-trump");
      return say("fred", "HIRE FATHER", 2500, tag && above(tag));
    }
    if (row !== null && Object.keys(more).length === 0) {
      return upgrade(1500);
    }
    // A price under somebody at work has no word on it, so he is told once what it buys.
    const { worthy } = this.lineup;
    const taught =
      state.gone.length > 0 || state.working.some((id) => cronyOf(state, id).raises > 0);
    if (worthy && !taught) {
      return say("raise", "GIVE A RAISE", 2500, above(worthy));
    }
    const mint = nextDenomination(state);
    if (state.mintTier === 0 && mint && canAfford(state, mint.price)) {
      return say("mint", "BIGGER MONEY", 3500, point(this.mintButton));
    }
    return ready && next.kind === "finale"
      ? say("signature", "MOVE UP IN LIFE", 4000, point(lot))
      : upgrade(DITHERS);
  }

  /** What ends the era has just come up for sale. It is shown once its row is in sight. */
  private unveil(): void {
    const { state } = this.session;
    if (hiddenOf(state)) {
      this.last = "hidden";
      return;
    }
    const [lot] = this.lots;
    if (this.last === null || !lot || forSale(state, "build")[0]?.kind !== "finale") {
      this.last = null;
      return;
    }
    this.last = "due";
    if (this.covered) {
      return;
    }
    if (this.shop.way(lot)?.to !== "button") {
      this.shop.bring("build", 0);
      return;
    }
    this.last = null;
    const { x, y } = lot.center;
    lot.reveal(this.settings.now.reducedMotion);
    this.audio.play("whoosh", 0.4);
    this.audio.play("mint-upgrade", 0.7);
    this.juice.ring(x, y, 70, PALETTE.gold);
    this.juice.burst(x, y, { frame: state.mintTier, count: 16, behindHim: true });
  }

  /** Opens the story of a thing on the map. Otherwise it presses gold on a state that he lost, or puts his hand on one that is peeling. */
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
    if (this.yard.daredAt(at, pointer.wasTouch ? FINGER.state : 1) !== null) {
      this.pickFight();
      return;
    }
    const thing = this.yard.thingAt(at, pointer.wasTouch ? FINGER.thing : 0);
    if (thing && this.moments.open(thing.id, pointer)) {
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

  /** Where his phone is, once he has one. */
  private phoneAt(): Rect | null {
    const { width, height } = this.scale;
    return reached(this.look, "apprentice")
      ? phoneSpot(layout(width, height).trump, this.trump)
      : null;
  }

  private pickFight(): void {
    const { state } = this.session;
    const name = nextFight(state)?.state;
    const cost = fightCost(state);
    if (name === undefined || !this.session.act(pickFight)) {
      this.audio.play("denied", 0.45);
      return;
    }
    const calm = this.settings.now.reducedMotion;
    const { x, y } = this.yard.gild(name, calm);
    this.audio.play("heat/gavel", 0.5);
    this.audio.play("mint-upgrade", 0.4);
    this.juice.shake(0.3);
    this.juice.ring(x, y, 44);
    this.say(name, `-${tightMoney(cost)}`, PALETTE.red);
  }

  private say(name: string, words: string, tint: number): void {
    const { x, y } = this.yard.locate(name);
    this.juice.words(x, y - 16, words, { font: "label", tint, ms: 1500, rise: 18, as: "state" });
  }

  /** Whatever the count has just done: a state begins to go, slips out from under his hand, or is gone. */
  private watchCount(before: GameState): void {
    const { state } = this.session;
    const { count, left } = works.of(state);
    for (const name of RETURN.states) {
      if (turnedGold(state, name) > 0 && turnedGold(before, name) === 0) {
        this.audio.play("mint-upgrade", 0.45);
        this.juice.shake(0.25);
        this.say(name, name.toUpperCase(), PALETTE.gold);
      }
    }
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
      this.session.note(letGo);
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

  /** Puts a button in a list for each of the first things in it. */
  private sell(list: ListId): ReadonlyArray<ShopButton> {
    return SHOP_KEYS[list].map((key, i) => {
      const next = (): Offer | Mystery | undefined => {
        const { state } = this.session;
        return list === "more"
          ? moreOffers(state)[this.shop.first + i]
          : list === "build"
            ? buildRows(state)[i]
            : newOffers(state, list)[i];
      };
      return this.shop.add({
        list,
        order: 1 + i,
        icon: "seal",
        smallIcon: "seal",
        ...(key && { key }),
        buy: () => this.purchase(next()),
        face: (state) => {
          const offer = next();
          return !offer
            ? null
            : offer.how === "mystery"
              ? this.covert(offer)
              : this.printed(state, offer);
        },
        tips: {
          story: () => void this.session.note(learnToHold),
          detail: () => {
            const offer = next();
            const { state } = this.session;
            return !offer
              ? { title: "", body: "" }
              : offer.how === "mystery"
                ? mysteryTip(state)
                : offer.how === "new"
                  ? shopTip(state, offer.thing, offer.back)
                  : moreTip(state, offer);
          },
        },
      });
    });
  }

  /** Gives nothing away but the shape of it, in lines as long as those of any other row. */
  private covert({ thing }: Mystery): ButtonFace {
    return {
      id: `mystery/${thing.id}`,
      title: "??????? ????",
      price: "???? ???????",
      detail: "?????????",
      brief: { price: "?????", detail: "??????" },
      mystery: true,
      progress: 0,
      ready: false,
      frame: 0,
      picture: inShop(thing.art),
    };
  }

  private printed(state: GameState, offer: Offer): ButtonFace {
    const { id, thing, how, price } = offer;
    const fresh = how === "new";
    const { name: upgrade = "", needs = 0 } = upgradeFor(thing.id) ?? {};
    const stake = stakeIn(state, thing);
    return {
      id,
      title: how === "upgrade" ? upgrade : thing.name,
      price: shortMoney(price),
      detail: fresh ? offers(state, thing) : adds(offer),
      brief: {
        price: priceBriefly(price),
        exact: tightMoney(price),
        detail: fresh ? offersBriefly(state, thing) : addsBriefly(offer),
      },
      golden: how === "upgrade",
      ...(!fresh && {
        owned: stake,
        ...(needs > 0 && { steps: { done: Math.min(stake, needs), of: needs } }),
      }),
      progress: state.cash / price,
      ready: canAfford(state, price),
      frame: 0,
      picture: inShop(thing.art),
    };
  }

  private purchase(offer: Offer | Mystery | undefined): boolean {
    if (!offer || offer.how === "mystery" || !this.session.act((state) => take(state, offer))) {
      return false;
    }
    this.audio.play("buy-property", 0.6);
    if (offer.how === "new") {
      this.audio.play("whoosh", 0.35);
      const line = spokenOn(`thing/${offer.thing.id}`);
      if (line) {
        this.audio.speak(line);
      }
    }
    return true;
  }

  /** There is more of it now, or it has its upgrade. */
  private grew(thing: Thing, upgraded: boolean): void {
    if (thing.era !== this.look) {
      return;
    }
    const calm = this.settings.now.reducedMotion;
    const at = this.yard.grow(thing, calm);
    this.juice.ring(at.x, at.y - 6, upgraded ? 60 : 26);
    if (upgraded) {
      this.audio.play("mint-upgrade", 0.6);
      this.juice.shake(0.3);
      this.juice.burst(at.x, at.y - 6, {
        frame: this.session.state.mintTier,
        count: 14,
        power: 0.9,
      });
      this.announce(at, (upgradeFor(thing.id)?.name ?? "").toUpperCase(), PALETTE.gold);
    } else {
      this.announce(at, grewTo(this.session.state, thing), PALETTE.gold);
    }
  }

  /** It lands on the map, and it pays from now on. */
  private landed(thing: Thing): void {
    if (thing.era !== this.look) {
      return;
    }
    const calm = this.settings.now.reducedMotion;
    const at = this.yard.land(thing, calm);
    this.time.delayedCall(calm ? 0 : DROP.ms, () => {
      this.audio.play("build-thud", 0.7);
      this.juice.shake(0.35);
      this.juice.ring(at.x, at.y - 4, 36);
      this.juice.burst(at.x, at.y - 6, {
        frame: this.session.state.mintTier,
        count: 7,
        power: 0.75,
      });
      if (thing.kind === "finale") {
        this.juice.flash(0xff_f2_b0, 0.6, 500);
        this.audio.play("mint-upgrade", 0.8);
        this.trump.cheer(2400);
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
    const { till } = this.stage();
    const spot = era === this.look ? this.yard.locate(at) : till;
    this.audio.play("withdrawal", 0.6);
    this.juice.ring(spot.x, spot.y - 4, 50);
    this.juice.burst(spot.x, spot.y - 6, {
      frame: this.session.state.mintTier,
      count: 24,
      power: 1.1,
      target: till,
    });
    const what = over.length > 1 ? "ENTERTAINMENT" : name.toUpperCase();
    const paid = over.reduce((sum, { lump }) => sum + lump, 0);
    this.announce(spot, `${what}: +${tightMoney(paid)}`, PALETTE.green);
  }

  /** Words over a place on the map, kept on the screen. */
  private announce({ x, y }: { x: number; y: number }, words: string, tint: number): void {
    const half = words.length * 3.6;
    this.juice.words(Math.min(this.scale.width - half, Math.max(half, x)), y - 26, words, {
      font: "label",
      tint,
      ms: 1500,
      rise: 24,
      as: "place",
    });
  }
}
