import Phaser from "phaser";
import { PALETTE, preloadArt } from "../art/art.ts";
import { drawInterface } from "../art/drawn.ts";
import { AudioDirector } from "../audio/director.ts";
import { readBank, trumpQuotes } from "../content/news.ts";
import { TIPS } from "../content/tips.ts";
import { DENOMINATIONS, PROPERTIES } from "../economy/balance.ts";
import { PEOPLE, person } from "../economy/cabinet.ts";
import {
  canAfford,
  denomination,
  flipCost,
  member,
  nextDenomination,
  propertyPrice,
  rates,
  severance,
  standing,
} from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { duration, money, rate, shortMoney } from "../economy/format.ts";
import type { OfflineReport } from "../economy/save.ts";
import { DEPTH, Juice } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { layout } from "../layout.ts";
import { Session } from "../session.ts";
import { Banner } from "../ui/banner.ts";
import { ShopButton } from "../ui/button.ts";
import { Cabinet } from "../ui/cabinet.ts";
import { CashReadout } from "../ui/cash.ts";
import { Letter } from "../ui/letter.ts";
import { Ticker } from "../ui/ticker.ts";
import { Tips } from "../ui/tips.ts";
import { Trump } from "../ui/trump.ts";
import { UsMap } from "../ui/us-map.ts";

const IDLE_MS = 25_000;
const RENT_MS = 1600;
/** He says "You're fired" first. Then the cannon. */
const LAUNCH_DELAY_MS = 620;
/** Excitement that sets off a frenzy line, and how far it must fall before the next one. */
const FRENZY = { at: 0.9, over: 0.4 };
/** Below this, time away is too short to be worth a letter. */
const WORTH_MENTIONING_SECONDS = 60;

const TENEMENT_MILESTONES = new Map<number, Milestone>([
  [1, ["SLUMLORD!", "YOUR FIRST TENEMENT. IT HAS CHARACTER. ALSO MOLD."]],
  [10, ["10 TENEMENTS", "THE TENANTS HAVE FORMED A COMMITTEE. ADORABLE."]],
  [25, ["25 TENEMENTS", "HOT WATER REMAINS A PREMIUM FEATURE."]],
  [50, ["50 TENEMENTS", "THE RATS HAVE UNIONIZED. YOU FIRED THE RATS."]],
  [100, ["100 TENEMENTS", "TECHNICALLY, THIS IS A CITY NOW."]],
]);
type Milestone = readonly [title: string, note: string];

export class GameScene extends Phaser.Scene {
  private readonly session = new Session();
  private audio!: AudioDirector;
  private juice!: Juice;
  private backdrop!: Phaser.GameObjects.TileSprite;
  private trump!: Trump;
  private cash!: CashReadout;
  private map!: UsMap;
  private cabinet!: Cabinet;
  private ticker!: Ticker;
  private banner!: Banner;
  private letter!: Letter;
  private tips!: Tips;
  private mintButton!: ShopButton;
  private tenementButton!: ShopButton;
  private sealed!: Phaser.GameObjects.BitmapText;
  private logo!: Phaser.GameObjects.Image;
  private soundToggle!: Phaser.GameObjects.Image;
  private musicToggle!: Phaser.GameObjects.Image;
  private sinceClick = 0;
  private rentMs = 0;
  private started = false;
  private frenzied = false;
  /** He has said the line, and the cannon is about to go off. */
  private firing = false;

  constructor() {
    super("game");
  }

  preload(): void {
    preloadArt(this);
    this.load.json("news-bank", "content/news-bank.json");
    AudioDirector.preload(this);
  }

  create(): void {
    drawInterface(this);
    const offline = this.session.load();
    this.audio = new AudioDirector(this);
    this.juice = new Juice(this);
    this.juice.onLand = () => {
      this.cash.hit();
      this.audio.play("coin-land", 0.22, 0.95 + this.trump.excitement * 0.4);
    };
    this.backdrop = this.add
      .tileSprite(-20, -20, 10, 10, "room")
      .setOrigin(0)
      .setDepth(DEPTH.backdrop);
    this.trump = new Trump(this);
    this.audio.onSpeak = (ms) => this.trump.talk(ms);
    this.trump.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) =>
      this.withdraw(pointer.worldX, pointer.worldY),
    );
    this.cash = new CashReadout(this);
    this.cash.snap(this.session.state.cash);
    this.map = new UsMap(this);
    const { properties, gilded } = this.session.state;
    this.map.restore(properties.tenement.owned, gilded);
    this.tips = new Tips(this);
    this.tips.add(
      { bounds: () => this.cash.rateBounds, tip: () => TIPS.cashRate(this.session.state) },
      { bounds: () => this.map.titleBounds, tip: () => TIPS.gilded(this.session.state) },
    );
    this.cabinet = new Cabinet(this, this.audio, this.tips, this.session.state, {
      hire: (id, seat) => this.hire(id, seat),
      fire: (id) => this.fire(id),
      refuse: ({ x, y }, why) =>
        this.juice.words(x, y, why, { font: "label", tint: PALETTE.red, ms: 1300, rise: 20 }),
    });
    this.cabinet.onWithdraw = (at) => this.withdrawal(at);
    this.ticker = new Ticker(this, trumpQuotes(readBank(this.cache.json.get("news-bank"))));
    this.banner = new Banner(this);
    this.letter = new Letter(this);
    this.createButtons();
    this.place();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.place());
    this.bindKeys();
    const save = (): void => this.session.save();
    this.game.events.on(Phaser.Core.Events.HIDDEN, save);
    window.addEventListener("pagehide", save);
    this.greet(offline);
    document.body.dataset.ready = "true";
  }

  update(_time: number, delta: number): void {
    const before = this.session.state;
    const away = this.session.tick(this.started && !this.letter.open);
    if (away && this.started && !this.letter.open) {
      this.showOffline(away);
    }
    const { state } = this.session;
    const income = rates(state);
    this.sinceClick += delta;
    this.juice.update(delta);
    this.cash.update(delta, state.cash, income.perSecond);
    this.audio.update(delta, this.sinceClick > IDLE_MS);
    this.refreshButtons();
    this.tips.enabled = this.started && !this.letter.open;
    this.tips.update(delta);
    this.noticeTraitors(before);
    if (this.juice.frozen) {
      return;
    }
    this.trump.update(delta);
    for (const button of [this.mintButton, this.tenementButton]) {
      button.update(delta);
    }
    this.ticker.update(delta);
    if (!this.started) {
      return;
    }
    this.cabinet.update(delta);
    this.collectRent(delta, income.properties.tenement);
  }

  /** Spots anyone who turned or flipped since the last frame. */
  private noticeTraitors(before: GameState): void {
    const { state } = this.session;
    before.seats.forEach((id, seat) => {
      if (id === null || !this.started) {
        return;
      }
      const now = standing(state, id);
      if (now === "turned" && standing(before, id) === "loyal") {
        this.turn(id);
      } else if (now === "away") {
        this.flip(id, seat, flipCost(before, id));
      }
    });
  }

  private turn(id: string): void {
    const { x, y } = this.cabinet.head(id);
    this.audio.duck(1500);
    this.audio.play("turn", 0.8);
    this.juice.shake(0.35);
    this.juice.ring(x, y, 70, PALETTE.red);
    this.banner.show(...person(id).turned);
  }

  /** What waiting too long costs: they talk to the press, and the money goes with them. */
  private flip(id: string, seat: number, cost: number): void {
    const { point } = this.cash;
    this.cabinet.betray(id, seat);
    this.audio.duck(3000);
    this.audio.play("flip", 0.9);
    this.banner.show(...person(id).flipped);
    this.juice.hitPause(120);
    this.juice.flash(0xff_ff_ff, 0.8, 380);
    this.juice.shake(0.9);
    this.juice.burst(point.x, point.y, {
      frame: this.session.state.mintTier,
      count: 34,
      power: 1.2,
      spread: 2.4,
    });
    this.juice.words(point.x, point.y + 34, `-${shortMoney(cost)}`, {
      tint: PALETTE.red,
      scale: 1.6,
      ms: 2600,
      rise: -14,
    });
    this.time.delayedCall(1300, () => this.audio.speak("flipped"));
  }

  private createButtons(): void {
    this.mintButton = new ShopButton(this, this.audio, this.tips, {
      icon: "mint",
      smallIcon: "mint-small",
      key: "M",
      buy: () => this.upgradeMint(),
      tips: {
        detail: () => TIPS.clickPays(this.session.state),
        owned: () => TIPS.clickPays(this.session.state),
        key: () => TIPS.hotkey("the next bill", "M"),
      },
    });
    this.tenementButton = new ShopButton(this, this.audio, this.tips, {
      icon: "tenement-shop",
      smallIcon: "tenement",
      key: PROPERTIES.tenement.hotkey,
      buy: () => this.buyTenement(),
      tips: {
        detail: () => TIPS.propertyRate(this.session.state),
        owned: () => TIPS.propertyCount(this.session.state),
        key: () => TIPS.hotkey("a tenement", PROPERTIES.tenement.hotkey),
      },
    });
    this.sealed = this.add
      .bitmapText(0, 0, "label", "NEXT PROPERTY: CLASSIFIED\nFILED IN THE BATHROOM", 8, 1)
      .setOrigin(0.5)
      .setTint(PALETTE.dim)
      .setDepth(DEPTH.hud);
    this.logo = this.add.image(0, 0, "logo-small").setOrigin(0.5, 1).setDepth(DEPTH.hud);
    const toggle = (base: number, isOn: () => boolean, flip: () => void) => {
      const image = this.add
        .image(0, 0, "toggles", base + (isOn() ? 0 : 1))
        .setDepth(DEPTH.hud)
        .setInteractive({ useHandCursor: true });
      image.on("pointerdown", () => {
        flip();
        image.setFrame(base + (isOn() ? 0 : 1)).setScale(1.4);
        this.tweens.add({ targets: image, scale: 1, duration: 300, ease: "Back.easeOut" });
        this.audio.play("ui-press", 0.5);
      });
      return image;
    };
    this.soundToggle = toggle(
      0,
      () => this.audio.soundOn,
      () => this.audio.toggleSound(),
    );
    this.musicToggle = toggle(
      2,
      () => this.audio.musicOn,
      () => this.audio.toggleMusic(),
    );
  }

  private place(): void {
    const { width, height } = this.scale;
    const spots = layout(width, height);
    this.backdrop
      .setSize(width + 40, height + 40)
      .setTilePosition(Math.round((640 - width) / 2) - 20, -20);
    this.trump.place(spots.trump);
    this.cash.place(spots.cash);
    this.map.place(spots.map);
    this.cabinet.place(spots.cabinet, spots.cabinetFrom);
    this.ticker.place(spots.ticker);
    this.letter.place(width, height);
    const { shop } = spots;
    const gap = 3;
    const roomy = shop.height > 250;
    const tall = Math.min(62, Math.floor((shop.height - (roomy ? 88 : 0)) / 2) - gap);
    [this.mintButton, this.tenementButton].forEach((button, i) =>
      button.place({ x: shop.x, y: shop.y + i * (tall + gap), width: shop.width, height: tall }),
    );
    this.sealed
      .setPosition(shop.x + shop.width / 2, shop.y + 2 * (tall + gap) + 24)
      .setVisible(roomy);
    this.logo.setPosition(shop.x + shop.width / 2, shop.y + shop.height - 2).setVisible(roomy);
    this.soundToggle.setPosition(spots.toggles.x, spots.toggles.y);
    this.musicToggle.setPosition(spots.toggles.x + 20, spots.toggles.y);
  }

  private bindKeys(): void {
    this.input.keyboard?.on("keydown", (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (this.letter.open) {
        if (!event.repeat && (event.key === " " || event.key === "Enter")) {
          this.letter.dismiss();
        }
        return;
      }
      const key = event.key.toLowerCase();
      if ((key === " " || key === "enter") && !event.repeat) {
        const { x, y } = this.trump.handPoint;
        this.withdraw(x + (Math.random() - 0.5) * 50, y);
      } else if (key === "m" && !event.repeat) {
        this.mintButton.press();
      } else if (key === PROPERTIES.tenement.hotkey) {
        this.tenementButton.press(event.repeat);
      } else {
        const hire = PEOPLE.find(({ hotkey }) => hotkey === key);
        if (hire) {
          this.cabinet.press(hire.id, event.repeat);
        }
      }
    });
  }

  private greet(offline: OfflineReport | null): void {
    const begin = (): void => {
      this.started = true;
      this.sinceClick = 0;
      this.audio.startMusic();
      this.audio.speak(this.session.returning ? "welcome-back" : "inherit");
      this.audio.play("news-stinger", 0.5);
      this.juice.rain([this.session.state.mintTier], 40);
      this.trump.cheer(900);
    };
    if (offline && offline.seconds >= WORTH_MENTIONING_SECONDS && offline.earned > 0) {
      this.showOffline(offline, begin);
      return;
    }
    this.letter.show(
      {
        title: "",
        amount: this.session.returning ? money(this.session.state.cash) : "$413,000,000",
        body: this.session.returning
          ? "Right where you left it. The accountants checked."
          : "You are Donald Trump. Father has left you a trust fund. Click it until money comes out.",
        action: this.session.returning ? "BACK TO WORK" : "TAP TO INHERIT",
      },
      begin,
    );
  }

  private showOffline(report: OfflineReport, after?: () => void): void {
    this.letter.show(
      {
        title: "WHILE YOU WERE GOLFING",
        amount: `+${money(report.earned)}`,
        body: `${duration(report.seconds)} of other people's work.`,
        action: "TAKE THE CREDIT",
      },
      () => {
        after?.();
        this.audio.speak("welcome-back");
        this.audio.play("jackpot", 0.5);
        this.juice.burst(this.scale.width / 2, this.scale.height / 2, {
          frame: this.session.state.mintTier,
          count: 40,
          power: 1.4,
          target: this.cash.point,
        });
      },
    );
  }

  private withdraw(x: number, y: number): void {
    if (this.letter.open) {
      return;
    }
    const { state } = this.session;
    const { perClick } = rates(state);
    this.session.click();
    this.sinceClick = 0;
    this.trump.poke(x);
    const { excitement } = this.trump;
    this.juice.burst(x, y, {
      frame: state.mintTier,
      count: 2 + Math.round(excitement * 2),
      power: 1.05 + excitement * 0.45,
      spread: 1.5,
      inFront: excitement < 0.15 ? 1 : 0,
      target: this.cash.point,
    });
    this.juice.words(x + (Math.random() - 0.5) * 76, y - 20, `+${shortMoney(perClick)}`, {
      tint: excitement > 0.75 ? PALETTE.gold : 0xff_ff_ff,
      scale: 1 + excitement * 0.35,
      rise: 74,
    });
    if (excitement > 0.75) {
      this.juice.shake(0.22);
    }
    if (excitement < FRENZY.over) {
      this.frenzied = false;
    }
    if (excitement > FRENZY.at && !this.frenzied) {
      this.frenzied = this.audio.speak("frenzy");
    } else {
      this.audio.speak("click");
    }
    const sound = denomination(state).kind === "coin" ? "click-coin" : "click-bill";
    this.audio.play(sound, 0.55, 0.92 + excitement * 0.45);
  }

  private upgradeMint(): boolean {
    if (!this.session.upgradeMint()) {
      return false;
    }
    const tier = this.session.state.mintTier;
    const face = DENOMINATIONS[tier]!;
    const { x, y } = this.mintButton.iconPoint;
    this.audio.speak("mint");
    this.audio.play("mint-upgrade", 0.8);
    this.audio.duck(1800);
    this.juice.flash(0xff_f2_b0, 0.8, 320);
    this.juice.hitPause(110);
    this.juice.shake(0.75);
    this.juice.ring(x, y, 80);
    this.juice.burst(x, y, { frame: tier, count: 36, power: 1.5, spread: 2.4 });
    this.juice.rain([tier], 60);
    this.trump.cheer(2200);
    this.banner.show(face.name.toUpperCase(), `EVERY CLICK NOW PAYS ${shortMoney(face.value)}`);
    if (face.kind === "bill") {
      this.audio.play("crowd-cheer", 0.7);
    }
    return true;
  }

  private hire(id: string, seat: number): boolean {
    const wasIn = this.session.state.seats.includes(id);
    if (!this.session.hire(id, seat)) {
      return false;
    }
    this.cabinet.show(this.session.state);
    const { level } = member(this.session.state, id);
    const { hired, milestones, level: unit, deeds, bark, they } = person(id);
    const milestone = level === 1 ? hired : milestones[level];
    const { x, y } = this.cabinet.head(id);
    if (!wasIn) {
      this.cabinet.arrive(id);
    } else {
      this.cabinet.act(id);
    }
    if (milestone) {
      this.audio.speak(bark);
    }
    this.audio.play(wasIn ? "raise" : "hire", 0.6);
    this.juice.ring(x, y, wasIn ? 34 : 60);
    this.juice.burst(x, y, {
      frame: this.session.state.mintTier,
      count: wasIn ? 8 : 18,
      power: 0.8,
    });
    const news = deeds?.[level - 1]?.name.toUpperCase() ?? `${unit} ${level}`;
    this.juice.words(
      x + 10,
      y - 30,
      wasIn ? news : level > 1 ? `${they.toUpperCase()}'S BACK!` : "HIRED!",
      {
        tint: PALETTE.gold,
      },
    );
    this.juice.shake(0.25);
    this.celebrate(milestone);
    return true;
  }

  /** The best moment in the game: the line, a beat, then everything goes off at once. */
  private fire(id: string): void {
    if (this.firing) {
      return;
    }
    this.firing = true;
    this.audio.duck(LAUNCH_DELAY_MS + 2600);
    this.audio.speak("fire");
    this.trump.shout(LAUNCH_DELAY_MS + 1100);
    this.banner.show("YOU'RE FIRED!", person(id).fired);
    this.juice.shake(0.4);
    this.time.delayedCall(LAUNCH_DELAY_MS, () => this.launch(id));
  }

  private launch(id: string): void {
    this.firing = false;
    const inTime = standing(this.session.state, id) === "turned";
    const payout = severance(this.session.state, id);
    if (!this.session.fire(id)) {
      return;
    }
    const at = this.cabinet.head(id);
    this.audio.play("fired", 0.9);
    this.cabinet.eject(id);
    this.juice.hitPause(170);
    this.juice.flash(0xff_3a_2a, 0.85, 420);
    this.juice.shake(1);
    this.juice.ring(at.x, at.y, 140, PALETTE.red);
    this.juice.burst(at.x, at.y, {
      frame: this.session.state.mintTier,
      count: inTime ? 90 : 26,
      power: 1.7,
      spread: 1.6,
      target: this.cash.point,
    });
    this.juice.words(Math.max(at.x, 76), at.y - 24, `+${shortMoney(payout)}`, {
      tint: PALETTE.green,
      scale: inTime ? 2 : 1.2,
      ms: 1900,
      rise: 16,
    });
    if (inTime) {
      this.time.delayedCall(650, () => {
        this.audio.play("jackpot", 0.6);
        this.juice.rain([this.session.state.mintTier], 90);
        this.trump.cheer(1800);
      });
    }
    this.time.delayedCall(2000, () => this.audio.speak(person(id).farewell));
  }

  private buyTenement(): boolean {
    if (!this.session.buyProperty("tenement")) {
      return false;
    }
    const { owned } = this.session.state.properties.tenement;
    const milestone = TENEMENT_MILESTONES.get(owned);
    if (!milestone) {
      this.audio.speak("buy");
    }
    this.audio.play("buy-property", 0.6);
    this.audio.play("whoosh", 0.35);
    this.map.build(owned, this.session.state.gilded, this.juice, (at, city) => {
      this.audio.play("build-thud", 0.7);
      this.juice.shake(0.42);
      this.juice.burst(at.x, at.y - 6, {
        frame: this.session.state.mintTier,
        count: 7,
        power: 0.75,
      });
      this.juice.words(at.x, at.y - 26, city.toUpperCase(), {
        font: "label",
        tint: PALETTE.gold,
        ms: 1300,
        rise: 24,
      });
      if (milestone) {
        this.audio.speak("tenement-milestone");
      }
      this.celebrate(milestone);
    });
    return true;
  }

  private celebrate(milestone: Milestone | undefined): void {
    if (!milestone) {
      return;
    }
    this.banner.show(...milestone);
    this.audio.play("fanfare", 0.6);
    this.audio.duck(2000);
    this.juice.hitPause(90);
    this.juice.flash(0xff_ff_ff, 0.6);
    this.juice.shake(0.65);
    this.juice.rain([this.session.state.mintTier], 45);
    this.trump.cheer(1800);
  }

  private withdrawal(at: Point): void {
    const { state } = this.session;
    const amount = rates(state).withdrawal;
    const taking = amount < 0;
    this.audio.play("withdrawal", 0.3);
    const bills = Math.min(8, Math.ceil(Math.abs(amount) / denomination(state).value));
    for (let i = 0; i < bills && !taking; i++) {
      this.juice.deliver(at, this.cash.point, state.mintTier);
    }
    this.juice.words(at.x, at.y - 22, `${taking ? "-" : "+"}${shortMoney(Math.abs(amount))}`, {
      font: "label",
      tint: taking ? PALETTE.red : PALETTE.green,
      rise: 18,
      ms: 900,
    });
  }

  private collectRent(delta: number, perSecond: number): void {
    this.rentMs += delta;
    if (perSecond === 0 || this.rentMs < RENT_MS) {
      return;
    }
    const spot = this.map.collect();
    if (!spot) {
      return;
    }
    const rent = (perSecond * this.rentMs) / 1000;
    this.rentMs = 0;
    this.audio.play("rent", 0.16);
    for (const { id, job } of PEOPLE) {
      if (job.kind === "boost" && standing(this.session.state, id) === "loyal") {
        this.cabinet.act(id);
      }
    }
    this.juice.deliver(spot, this.cash.point, this.session.state.mintTier);
    this.juice.words(spot.x, spot.y - 4, `RENT +${shortMoney(rent)}`, {
      font: "label",
      tint: PALETTE.green,
      rise: 20,
      ms: 900,
    });
  }

  private refreshButtons(): void {
    const { state } = this.session;
    const next = nextDenomination(state);
    this.mintButton.show({
      title: next ? `Mint ${next.name}` : "Mint maxed",
      price: next ? shortMoney(next.price) : "SOLD OUT",
      detail: next ? `CLICK PAYS ${shortMoney(next.value)}` : "THE FED SAYS STOP",
      progress: next ? state.cash / next.price : 0,
      ready: next !== null && canAfford(state, next.price),
      frame: state.mintTier + (next ? 1 : 0),
    });
    this.cabinet.show(state);
    const def = PROPERTIES.tenement;
    const price = propertyPrice(state, "tenement");
    this.tenementButton.show({
      title: def.name,
      price: shortMoney(price),
      detail: `+${rate(def.baseIncome)}`,
      owned: state.properties.tenement.owned,
      progress: state.cash / price,
      ready: canAfford(state, price),
      frame: 0,
    });
  }
}
