import { PALETTE } from "../art/art.ts";
import type { Nudge } from "../content/guide.ts";
import type { Tip } from "../content/tips.ts";
import type { GameState, Rates } from "../economy/economy.ts";
import { canAfford, nextDenomination } from "../economy/economy.ts";
import { shortMoney, tightRate } from "../economy/format.ts";
import { GameScene } from "../scenes/game.ts";
import visitors from "../mechanics/visitors/view.ts";
import { Session } from "../session.ts";
import { Views } from "../stage/views.ts";
import type { MakeView, TableMap } from "../stage/stage.ts";
import { above, below, beside } from "../ui/guide.ts";
import type { Spot } from "../ui/guide.ts";
import { Shop } from "../ui/shop.ts";
import type { ShopItem } from "../ui/shop.ts";
import { middleOf } from "../ui/tilt.ts";
import { ROWS } from "./balance.ts";
import { THINGS, thingOf } from "./facts.ts";
import { EraMap } from "./map.ts";
import {
  admired,
  billFor,
  canOrder,
  FINALE,
  isOpen,
  isWary,
  jobIn,
  nextIn,
  order,
  shutFor,
  works,
} from "./model.ts";
import type { Order } from "./model.ts";
import { inShop, preloadAway } from "./pictures.ts";
import view from "./view.ts";
import { mapTip, paysNow, rateTip, rowTip, signTip } from "./words.ts";

const HOVERS = !matchMedia("(hover: none)").matches;
const VERB = HOVERS ? "CLICK" : "TAP";
const SAVE = "tmm2.away";
/** Enough to know what a click does. */
const CLICKS = 3;

/** Whoever visits keeps to the table, because the wall above it belongs to the line. */
const overTheTable: MakeView = (stage) => {
  const usual = visitors(stage);
  return {
    ...usual,
    place(layout) {
      const { map } = layout;
      const top = middleOf(map).y - 18;
      const below = { ...map, y: top, height: map.y + map.height - top };
      usual.place?.({ ...layout, map: below });
    },
  };
};

/** Saves from the usual game are about another country. */
class AwaySession extends Session {
  protected override accepts(state: GameState): boolean {
    return works.id in state.mechanics || state.lifetimeEarned === 0;
  }
}

const say = (at: Nudge["at"], says: string, afterMs: number, spot: Spot | null) => ({
  nudge: { at, says, afterMs },
  spot,
});

/** The game in which it is all built first, and paid for afterwards, or not. */
export class AwayScene extends GameScene {
  private yard!: EraMap;
  private built = 0;
  private topped: string | null = null;

  override preload(): void {
    super.preload();
    if (!this.textures.exists("away/new-york")) {
      preloadAway(this);
    }
  }

  override create(): void {
    super.create();
    this.built = works.of(this.session.state).told;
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
      { id: "build", label: "BUILD NOW, PAY LATER", opens: "trust-fund-kid", empty: "" },
    ]);
  }

  protected override makeViews(): Views {
    return new Views(this.stage(), { [works.id]: view, visitors: overTheTable });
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
      for (const { n, what, thing } of news) {
        if (n > this.built && what === "finished" && thingOf(thing).row !== null) {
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
    if (state.era !== before.era) {
      this.enterEra(before);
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

  /** Whoever takes the blame goes out of the cannon, like anybody else he is finished with. */
  protected override leave(id: string, seat: number, cost: number): void {
    const { news } = works.of(this.session.state);
    if (news.some(({ n, what }) => n > this.built && what === "blamed")) {
      this.audio.play("fired", 0.9);
      this.cabinet.eject(id);
      this.juice.shake(0.8);
      return;
    }
    super.leave(id, seat, cost);
  }

  protected override hint(): { nudge: Nudge; spot: Spot | null } | null {
    const { state } = this.session;
    if (state.era !== "trust-fund-kid" || this.floor.kind === "door") {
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
    const { done, jobs } = works.of(state);
    if (done.length === 0) {
      return Object.keys(jobs).length === 0
        ? say("tenement", "HAVE IT BUILT", 600, button("brooklyn"))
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
        const price = billFor(state, next);
        const shut = shutFor(state, which);
        const upfront = which === FINALE || isWary(state, which);
        const pays = `+${tightRate(paysNow(state, next))}`;
        const detail =
          shut > 0
            ? `JUDGE: ${Math.ceil(shut)}S`
            : job && admired(state) === next
              ? "FINISHED"
              : job
                ? `READY IN ${Math.ceil(job.left)}S`
                : which === FINALE
                  ? "SHOW THE MONEY"
                  : upfront
                    ? "CASH UP FRONT"
                    : `${pays} ${next.seconds}S`;
        return {
          title: next.name,
          price: shortMoney(price),
          detail,
          owned: this.rowOf(which),
          progress: job ? 1 - job.left / next.seconds : upfront ? state.cash / price : 0,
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
