import Phaser from "phaser";
import { PALETTE, preloadArt, shopArt, upgradeArt } from "../art/art.ts";
import { composeArt, drawInterface, drawLooks } from "../art/drawn.ts";
import type { EraId } from "../economy/eras.ts";
import { AudioDirector } from "../audio/director.ts";
import { fetchBank, trumpQuotes } from "../content/news.ts";
import type { NewsItem } from "../content/news.ts";
import { FACTS, FIRSTS, TENEMENT_MILESTONES, TRANSITIONS } from "../content/story.ts";
import type { Milestone } from "../content/story.ts";
import { TIPS } from "../content/tips.ts";
import type { Tip } from "../content/tips.ts";
import { nudge } from "../content/guide.ts";
import type { Nudge } from "../content/guide.ts";
import { DENOMINATIONS, PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import { calledBy, PEOPLE, person } from "../economy/cabinet.ts";
import {
  canAfford,
  denomination,
  flipCost,
  member,
  nextDenomination,
  nextSite,
  nextUpgrade,
  propertyPrice,
  rates,
  severance,
  staff,
  standing,
  yieldOf,
} from "../economy/economy.ts";
import type { GameState, Rates } from "../economy/economy.ts";
import { era, reached } from "../economy/eras.ts";
import { duration, factor, money, shortMoney, tightMoney, tightRate } from "../economy/format.ts";
import type { OfflineReport } from "../economy/save.ts";
import { Juice } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { layout } from "../layout.ts";
import { doneLoading, showProgress } from "../loading.ts";
import { SettingsStore } from "../settings.ts";
import { showRegions } from "../stage/region-guide.ts";
import type { Stage, TableMap } from "../stage/stage.ts";
import { Views } from "../stage/views.ts";
import { Session } from "../session.ts";
import { Banner } from "../ui/banner.ts";
import type { ShopButton } from "../ui/button.ts";
import { Cabinet } from "../ui/cabinet.ts";
import { CashReadout } from "../ui/cash.ts";
import { Curtain } from "../ui/curtain.ts";
import { Dock } from "../ui/dock.ts";
import type { DockButton } from "../ui/dock.ts";
import { EraBar } from "../ui/era-bar.ts";
import { Exits } from "../ui/exits.ts";
import { Floor } from "../ui/floor.ts";
import { above, below, beside, Guide } from "../ui/guide.ts";
import type { Spot } from "../ui/guide.ts";
import { changelogPage } from "../ui/changelog-page.ts";
import { keysPage } from "../ui/keys-page.ts";
import { Letter } from "../ui/letter.ts";
import { Overlays } from "../ui/overlays.ts";
import type { OverlayId } from "../ui/overlays.ts";
import { Room } from "../ui/room.ts";
import { openSaveBox } from "../ui/save-box.ts";
import { SendOff } from "../ui/send-off.ts";
import type { Leaver } from "../ui/send-off.ts";
import { settingsPage } from "../ui/settings-page.ts";
import { Shop } from "../ui/shop.ts";
import { Ticker } from "../ui/ticker.ts";
import { Tips } from "../ui/tips.ts";
import { Trump } from "../ui/trump.ts";
import { UsMap } from "../ui/us-map.ts";
import { Verdict } from "../ui/verdict.ts";

const HOVERS = !matchMedia("(hover: none)").matches;
const VERB = HOVERS ? "CLICK" : "TAP";
const IDLE_MS = 25_000;
/** You hear of a property once you have earned this share of what it costs. */
const HEARSAY = 0.4;
const RENT_MS = 1600;
/** The numbers off each click take turns, so that none lands on the last. */
const COLUMNS = [-34, 38, 2, -58, 62];
/** He says "You're fired" first. Then the cannon. */
const LAUNCH_DELAY_MS = 620;
/** The banner leaves in time for what he really said about them. */
const FIRED_MS = 2500;
/** Excitement that sets off a frenzy line, and how far it must fall before the next one. */
const FRENZY = { at: 0.9, over: 0.4 };
/** Below this, time away is too short to be worth a letter. */
const WORTH_MENTIONING_SECONDS = 60;

export class GameScene extends Phaser.Scene {
  protected readonly session = this.openSession();
  protected readonly settings = new SettingsStore();
  protected floor!: Floor;
  protected audio!: AudioDirector;
  protected juice!: Juice;
  private room!: Room;
  protected look!: EraId;
  protected trump!: Trump;
  private cash!: CashReadout;
  private map!: TableMap;
  private country!: UsMap;
  protected cabinet!: Cabinet;
  private ticker!: Ticker;
  private banner!: Banner;
  private letter!: Letter;
  private verdict!: Verdict;
  private exits!: Exits;
  private sendOff!: SendOff;
  private curtain!: Curtain;
  private guide!: Guide;
  protected tips!: Tips;
  private mintButton!: ShopButton;
  protected shop!: Shop;
  private dock!: Dock;
  private eraBar!: EraBar;
  private overlays!: Overlays;
  private views!: Views;
  private sinceClick = 0;
  private rentMs = 0;
  private started = false;
  private frenzied = false;
  /** He has said the line, and the cannon is about to go off. */
  private firing = false;
  /** The player knows that the last save failed. */
  private warned = false;
  /** Another tab has the game now. */
  private aside = false;
  /** Which column the next click's number goes up. */
  private column = 0;

  constructor() {
    super("game");
  }

  preload(): void {
    if (this.textures.exists("marble")) {
      return;
    }
    this.load.on(Phaser.Loader.Events.PROGRESS, showProgress);
    preloadArt(this);
    AudioDirector.preload(this);
  }

  create(): void {
    this.started = false;
    this.firing = false;
    this.floor = new Floor();
    drawInterface(this);
    composeArt(this);
    drawLooks(this);
    const offline = this.session.load();
    this.look = this.session.state.era;
    this.audio = new AudioDirector(this, this.settings.now);
    this.juice = new Juice(this, this.settings.now);
    this.juice.onLand = () => {
      this.cash.hit();
      this.audio.play("coin-land", 0.22, 0.95 + this.trump.excitement * 0.4);
    };
    this.room = new Room(this, this.look);
    this.trump = new Trump(this);
    this.trump.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) =>
      this.withdraw(pointer.worldX, pointer.worldY),
    );
    this.cash = new CashReadout(this, this.look);
    this.juice.keepClear = () => [
      this.cash.bounds,
      layout(this.scale.width, this.scale.height).ticker,
    ];
    this.cash.snap(this.session.state.cash);
    this.map = this.makeMap();
    this.map.restore(this.session.state);
    this.tips = new Tips(this);
    this.tips.card = () => this.floor.bounds;
    this.tips.add(
      { bounds: () => this.cash.rateBounds, tip: () => this.explainRate() },
      { bounds: () => this.map.titleBounds, tip: () => this.explainSign() },
      {
        bounds: () => this.map.pointed?.area ?? null,
        find: (point, reach) => this.map.find(point, reach),
        tip: () => this.explainMap(),
      },
    );
    this.cabinet = new Cabinet(this, this.audio, this.tips, this.session.state, {
      hire: (id, seat) => this.hire(id, seat),
      fire: (id) => this.fire(id),
      refuse: ({ x, y }, why) =>
        this.juice.words(x, y, why, { font: "label", tint: PALETTE.red, ms: 1300, rise: 20 }),
      calm: () => this.settings.now.reducedMotion,
      boast: ({ x, y }, what, good) =>
        this.juice.words(x, y, what, {
          font: "label",
          tint: good ? PALETTE.gold : PALETTE.red,
          ms: 1500,
          rise: 20,
        }),
    });
    this.cabinet.onWithdraw = (at) => this.withdrawal(at);
    this.ticker = new Ticker(this);
    this.banner = new Banner(this, this.floor);
    this.verdict = new Verdict(this, this.floor);
    this.exits = new Exits({
      scene: this,
      audio: this.audio,
      juice: this.juice,
      banner: this.banner,
      verdict: this.verdict,
      cabinet: this.cabinet,
      trump: this.trump,
      money: () => ({ frame: this.session.state.mintTier, till: this.cash.point }),
    });
    this.sendOff = new SendOff(this);
    this.sendOff.onShow = ({ def }) => {
      this.audio.play("cabinet/sendoff", 0.9);
      this.time.delayedCall(700, () => this.audio.speak(def.farewell));
    };
    this.letter = new Letter(this, () => this.settings.now.reducedMotion);
    this.letter.onStamp = () => {
      this.audio.play("build-thud", 0.8);
      this.juice.shake(0.5);
    };
    this.guide = new Guide(this, () => this.settings.now.reducedMotion);
    this.curtain = new Curtain(this, this.settings.now);
    this.eraBar = new EraBar(this, this.tips, this.session.state);
    this.overlays = new Overlays(this, this.audio);
    this.overlays.fill(
      "settings",
      settingsPage(
        this,
        this.audio,
        this.settings,
        () => this.moveSave(),
        HOVERS ? () => this.overlays.show("keys") : null,
      ),
    );
    this.overlays.fill(
      "keys",
      keysPage(this, () => this.session.state.era),
    );
    this.overlays.fill("changelog", changelogPage(this, this.audio));
    this.createButtons();
    this.createDock();
    this.views = this.makeViews();
    this.decorate();
    this.views.open();
    this.audio.follow(this.session.state.era);
    this.place();
    this.bindKeys();
    this.listen();
    this.greet(offline);
    document.body.dataset.ready = "true";
    doneLoading();
  }

  protected openSession(): Session {
    return new Session();
  }

  protected makeMap(): TableMap {
    this.country = new UsMap(this, this.look);
    return this.country;
  }

  protected makeShop(): Shop {
    return new Shop(this, this.audio, this.tips, this.session.state);
  }

  protected makeViews(): Views {
    return new Views(this.stage());
  }

  /** Listens to the window for as long as this scene runs. */
  private listen(): void {
    const save = (): void => this.session.save();
    const place = (): void => this.place();
    const checkTab = (): void => this.session.checkTab();
    window.addEventListener("storage", checkTab);
    this.scale.on(Phaser.Scale.Events.RESIZE, place);
    this.game.events.on(Phaser.Core.Events.HIDDEN, save);
    window.addEventListener("pagehide", save);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, place);
      this.game.events.off(Phaser.Core.Events.HIDDEN, save);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("storage", checkTab);
      this.sound.removeAll();
    });
  }

  protected stage(): Stage {
    const { session, cash } = this;
    const dressed = (): EraId => this.look;
    const started = (): boolean => this.started;
    return {
      get started() {
        return started();
      },
      scene: this,
      audio: this.audio,
      juice: this.juice,
      banner: this.banner,
      floor: this.floor,
      tips: this.tips,
      shop: this.shop,
      overlays: this.overlays,
      map: this.map,
      trump: this.trump,
      settings: this.settings.now,
      get state() {
        return session.state;
      },
      get look() {
        return dressed();
      },
      get till() {
        return cash.point;
      },
      act: (change) => session.act(change),
      restart: () => {
        // Once this scene has stopped, so that nothing on it has to show a run it was not made for.
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => session.restart());
        this.scene.restart();
      },
    };
  }

  /** Says so once when the browser will not save, and stands aside for a newer tab. */
  private checkSave(): void {
    const { unsaved, displaced } = this.session;
    if (unsaved && !this.warned) {
      this.banner.show(
        "NOT SAVED",
        "This browser refuses to save your fortune. Copy your save from Settings before you go.",
        { kind: "unsaved", rank: "alarm", fresh: Infinity },
      );
    }
    this.warned = unsaved;
    if (displaced && !this.aside) {
      this.aside = true;
      this.overlays.close();
      this.sound.mute = true;
      this.letter.show(
        {
          title: "ANOTHER TAB",
          amount: "TWO TRUMPS",
          body: "The game is open somewhere else, and only that one is saved. This one has stopped.",
          action: "PLAY HERE INSTEAD",
        },
        () => location.reload(),
      );
    }
  }

  /** Whether a card is covering the game. Nobody turns or flips behind one. */
  protected get covered(): boolean {
    return (
      !this.started ||
      this.letter.open ||
      this.overlays.open ||
      this.curtain.open ||
      this.sendOff.open ||
      this.views.covering
    );
  }

  update(_time: number, delta: number): void {
    const before = this.session.state;
    const away = this.session.tick(!this.covered);
    this.checkSave();
    if (away && this.started && !this.letter.open && !this.views.covering) {
      this.overlays.close();
      this.showOffline(away);
    }
    const { state } = this.session;
    const income = rates(state);
    this.sinceClick += delta;
    this.juice.update(delta);
    this.cash.update(delta, state.cash, income.perSecond);
    const idle = this.sinceClick > IDLE_MS;
    this.audio.update(delta, idle);
    if (idle && !this.covered) {
      this.audio.speak("idle");
    }
    this.cabinet.show(state);
    this.eraBar.show(state);
    this.map.show(state);
    this.curtain.update(delta);
    this.shop.refresh(state);
    this.overlays.update(delta);
    this.tips.enabled = !this.covered;
    this.tips.update(delta);
    this.noticeTraitors(before);
    this.views.update(delta);
    this.keepFloor(delta);
    if (this.juice.frozen) {
      return;
    }
    this.trump.update(delta, this.settings.now.reducedMotion, this.audio.voice);
    this.shop.update(delta);
    this.ticker.update(delta);
    if (!this.started) {
      return;
    }
    this.pointOut(delta);
    this.cabinet.update(delta);
    this.collectRent(delta, this.rent(income));
  }

  protected rent({ properties }: Rates): number {
    return Object.values(properties).reduce((sum, each) => sum + each, 0);
  }

  /** Shows somebody new what to press next. */
  private pointOut(delta: number): void {
    const next = this.covered ? null : this.hint();
    this.guide.update(delta, next && next.nudge, next && next.spot);
  }

  protected hint(): { nudge: Nudge; spot: Spot | null } | null {
    const next = nudge(this.session.state, this.shop.offers("upgrades"), VERB, this.tips.asked);
    return next && { nudge: next, spot: this.spot(next) };
  }

  private spot({ at }: Nudge): Spot | null {
    if (at === "him") {
      return { ...this.trump.chest, way: "up" };
    }
    if (at === "fred") {
      const seat = this.cabinet.offer("fred-trump");
      return seat && above(seat);
    }
    const way =
      at === "upgrades"
        ? this.shop.way("upgrades", null)
        : this.shop.way(
            "build",
            { tenement: shopArt("tenement"), mint: "mint", signature: "seal" }[at],
          );
    // On a phone he stands where the arrow would.
    const upright = this.scale.height > this.scale.width;
    return way && (way.to === "tab" || upright ? below(way.at) : beside(way.at));
  }

  /** Nothing is read behind a card, and nothing is left lying under a curtain or the ending. */
  private keepFloor(delta: number): void {
    const { floor } = this;
    const swept = this.curtain.open || this.views.covering;
    if (swept && !floor.closed) {
      floor.clear();
    }
    floor.closed = this.covered;
    floor.update(delta);
    document.body.dataset.card = floor.kind ?? "";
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
        this.leave(id, seat, flipCost(before, id));
      }
    });
  }

  private turn(id: string): void {
    const { x, y } = this.cabinet.head(id);
    this.audio.duck(1500);
    this.audio.play("turn", 0.8);
    this.juice.shake(0.35);
    this.juice.ring(x, y, 70, PALETTE.red);
    this.banner.show(...person(id).turned, { rank: "alarm" });
  }

  /** What comes of waiting too long depends on who it is. */
  private leave(id: string, seat: number, cost: number): void {
    const { exit } = person(id);
    if (exit === "fall") {
      this.exits.fall(id, seat);
    } else if (exit === "stiffed") {
      this.exits.collapse(id, seat);
    } else {
      this.flip(id, seat, cost);
    }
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
    this.juice.words(point.x, point.y + 34, `-${tightMoney(cost)}`, {
      tint: PALETTE.red,
      scale: 1.6,
      ms: 2600,
      rise: -14,
    });
    this.time.delayedCall(1300, () => this.audio.speak("flipped"));
    const def = person(id);
    this.time.delayedCall(2400, () => this.verdict.show(def, def.later ?? def.quote));
  }

  private createButtons(): void {
    this.shop = this.makeShop();
    this.sellMint();
    this.sellThings();
  }

  protected sellMint(): void {
    this.mintButton = this.shop.add({
      tab: "build",
      order: 0,
      icon: "mint",
      smallIcon: "mint-small",
      key: "M",
      buy: () => this.upgradeMint(),
      face: (state) => {
        const next = nextDenomination(state);
        return (
          next && {
            title: `Mint ${next.name}`,
            price: shortMoney(next.price),
            detail: `CLICK PAYS ${tightMoney(next.value)}`,
            progress: state.cash / next.price,
            ready: canAfford(state, next.price),
            frame: state.mintTier + 1,
          }
        );
      },
      tips: {
        detail: () => TIPS.clickPays(this.session.state),
        key: () => TIPS.hotkey("the next bill", "M"),
      },
    });
  }

  /** Everything the shop has besides bigger money. */
  protected sellThings(): void {
    const properties = Object.values(PROPERTIES);
    properties.forEach(({ id }, i) => this.sell(id, properties.length - i));
    this.shop.add({
      tab: "build",
      order: 10,
      icon: "seal",
      smallIcon: "seal",
      buy: () => this.closeEra(),
      face: (state) => {
        const { signature } = era(state.era);
        return (
          signature && {
            title: signature.name,
            price: shortMoney(signature.price),
            detail: "NEXT ERA",
            progress: state.cash / signature.price,
            ready: canAfford(state, signature.price),
            frame: 0,
          }
        );
      },
      tips: { detail: () => TIPS.signature(this.session.state) },
    });
  }

  /** A property's button, and in the next tab the one for whatever improves it. */
  private sell(id: PropertyId, order: number): void {
    const def = PROPERTIES[id];
    const icons = { smallIcon: id };
    this.shop.add({
      tab: "build",
      order: 20 + order,
      icon: shopArt(id),
      ...icons,
      key: def.hotkey,
      buy: () => this.buyProperty(id),
      face: (state) => {
        const { owned } = state.properties[id];
        const heard = owned > 0 || state.lifetimeEarned >= def.basePrice * HEARSAY;
        if (!reached(state.era, def.opens) || !heard) {
          return null;
        }
        const price = propertyPrice(state, id);
        return {
          title: def.name,
          price: shortMoney(price),
          detail: `+${tightRate(yieldOf(state, id))}`,
          owned,
          progress: state.cash / price,
          ready: canAfford(state, price),
          frame: 0,
        };
      },
      tips: {
        detail: () => TIPS.propertyRate(this.session.state, id),
        owned: () => TIPS.propertyCount(this.session.state, id),
        key: () => TIPS.hotkey(def.name, def.hotkey),
      },
    });
    this.shop.add({
      tab: "upgrades",
      order,
      icon: upgradeArt(id),
      smallIcon: upgradeArt(id),
      buy: () => this.upgradeProperty(id),
      face: (state) => {
        const next = nextUpgrade(state, id);
        if (!next || state.properties[id].owned < next.needs) {
          return null;
        }
        return {
          title: FACTS[id].upgrades[next.step]!.name,
          price: shortMoney(next.price),
          detail: `${def.name.toUpperCase()} ${factor(next.multiplier)}`,
          progress: state.cash / next.price,
          ready: canAfford(state, next.price),
          frame: 0,
        };
      },
      tips: { detail: () => TIPS.upgrade(this.session.state, id) },
    });
  }

  private createDock(): void {
    const { settings, audio, overlays } = this;
    const opens = (frame: number, id: OverlayId): DockButton => ({
      frame,
      isOn: () => true,
      press: () => overlays.show(id),
    });
    this.dock = new Dock(this, this.tips, [
      {
        frame: 0,
        isOn: () => settings.now.soundOn,
        press: () => {
          settings.flip("soundOn");
          audio.hush();
          audio.play("ui-press", 0.5);
        },
      },
      {
        frame: 2,
        isOn: () => settings.now.musicOn,
        press: () => {
          settings.flip("musicOn");
          audio.play("ui-press", 0.5);
        },
      },
      opens(4, "achievements"),
      opens(6, "statistics"),
      opens(8, "settings"),
      {
        ...opens(10, "changelog"),
        tip: { title: "What's New", body: "What has changed in how you play, newest first." },
      },
    ]);
  }

  private moveSave(): void {
    openSaveBox(this.session.export(), (code) => {
      if (!this.session.import(code)) {
        return false;
      }
      this.scene.restart();
      return true;
    });
  }

  private place(): void {
    const { width, height } = this.scale;
    const spots = layout(width, height);
    this.room.place(spots);
    this.trump.place(spots.trump);
    this.cash.place(spots.cash);
    this.map.place(spots.map);
    this.cabinet.place(spots.cabinet, spots.cabinetFrom);
    this.ticker.place(spots.ticker);
    this.letter.place(width, height);
    this.sendOff.place();
    const { x, y, width: chest } = spots.trump;
    this.verdict.place({ x, y, width: chest, height: spots.dock.y - y - 4 }, spots.map);
    if (this.curtain.open) {
      this.curtain.place();
    }
    this.eraBar.place(spots.era);
    const upright = height > width;
    this.banner.place(upright ? spots.map.y + 40 : spots.cabinet.y + 4);
    this.shop.place(spots.tabs, spots.shop);
    this.dock.place(spots.dock);
    this.views.place(spots);
    this.overlays.build();
    if (new URLSearchParams(location.search).has("regions")) {
      showRegions(this, spots);
    }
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
      if (this.curtain.open) {
        if (!event.repeat && (event.key === " " || event.key === "Enter")) {
          this.curtain.skip();
        }
        return;
      }
      if (this.sendOff.open) {
        if (!event.repeat && (event.key === " " || event.key === "Enter")) {
          this.sendOff.dismiss();
        }
        return;
      }
      if (this.overlays.open) {
        if (event.key === "Escape") {
          this.overlays.close();
        }
        return;
      }
      const key = event.key.toLowerCase();
      if (this.views.covering) {
        this.views.key(key, event.repeat);
        return;
      }
      if (this.views.firstKey(key, event.repeat)) {
        return;
      }
      if ((key === " " || key === "enter") && !event.repeat) {
        const { x, y } = this.trump.handPoint;
        this.withdraw(x + (Math.random() - 0.5) * 50, y);
      } else if (key === "?") {
        this.overlays.show("keys");
      } else if (!this.shop.key(key, event.repeat)) {
        const hire = calledBy(key, this.session.state.era);
        if (hire) {
          this.cabinet.press(hire.id, event.repeat);
        } else {
          this.views.key(key, event.repeat);
        }
      }
    });
  }

  private greet(offline: OfflineReport | null): void {
    const staged = !this.session.returning;
    const begin = (): void => {
      if (staged) {
        this.curtain.raise(() => this.trump.enter(this.settings.now.reducedMotion));
        this.audio.play("whoosh", 0.7);
        this.audio.play("crowd-cheer", 0.5);
        this.audio.play("fanfare", 0.5);
      }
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
    if (staged) {
      this.curtain.drop();
    }
    this.letter.show(
      {
        staged,
        title: "",
        amount: this.session.returning ? money(this.session.state.cash) : "$413,000,000",
        body: this.session.returning
          ? "Right where you left it. The accountants checked."
          : (this.views.greeting() ??
            `You are Donald Trump. Father has left you a trust fund. ${VERB === "TAP" ? "Tap" : "Click"} it until money comes out.`),
        action: this.session.returning ? "BACK TO WORK" : `${VERB} TO INHERIT`,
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
    if (this.covered) {
      return;
    }
    const { state } = this.session;
    const { perClick } = rates(state);
    const first = state.lifetimeEarned === 0;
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
    this.column = (this.column + 1) % COLUMNS.length;
    this.juice.words(x + COLUMNS[this.column]!, y - 20, `+${tightMoney(perClick)}`, {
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
    if (first) {
      this.firstCent(x, y);
    }
  }

  /** One cent, and all the ceremony it deserves. */
  private firstCent(x: number, y: number): void {
    const { point } = this.cash;
    this.audio.play("jackpot", 0.6);
    this.audio.play("fanfare", 0.5);
    this.juice.hitPause(110);
    this.juice.flash(0xff_f2_b0, 0.7, 320);
    this.juice.shake(0.6);
    this.juice.ring(x, y, 120);
    this.juice.burst(x, y, {
      frame: this.session.state.mintTier,
      count: 30,
      power: 1.4,
      spread: 2.2,
      target: point,
    });
    this.trump.cheer(1500);
    this.banner.show("SELF-MADE MAN!", "ONE WHOLE CENT. NOBODY HELPED YOU.", { lasts: 3000 });
  }

  private upgradeMint(): boolean {
    if (!this.session.upgradeMint()) {
      return false;
    }
    const tier = this.session.state.mintTier;
    const face = DENOMINATIONS[tier]!;
    const { x, y } = this.mintButton.iconPoint;
    this.audio.speak(face.opens ? "own-face" : "mint");
    this.audio.play("mint-upgrade", 0.8);
    this.audio.duck(1800);
    this.juice.flash(0xff_f2_b0, 0.8, 320);
    this.juice.hitPause(110);
    this.juice.shake(0.75);
    this.juice.ring(x, y, 80);
    this.juice.burst(x, y, { frame: tier, count: 36, power: 1.5, spread: 2.4 });
    this.juice.rain([tier], 60);
    this.trump.cheer(2200);
    this.banner.show(
      face.name.toUpperCase(),
      face.note ?? `EVERY CLICK NOW PAYS ${shortMoney(face.value)}`,
    );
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
      wasIn
        ? news
        : level > 1
          ? `${they.toUpperCase()}${they === "they" ? "'RE" : "'S"} BACK!`
          : "HIRED!",
      {
        tint: PALETTE.gold,
      },
    );
    this.juice.shake(0.25);
    this.celebrate(milestone);
    const { welcome } = person(id);
    if (welcome && level === 1) {
      this.verdict.show(person(id), welcome);
    }
    return true;
  }

  /** The best moment in the game: the line, a beat, then everything goes off at once. */
  private fire(id: string): void {
    if (this.firing) {
      return;
    }
    const { exit } = person(id);
    if (exit === "promoted" || exit === "stiffed") {
      const seat = this.session.state.seats.indexOf(id);
      const paid = severance(this.session.state, id);
      if (!this.session.fire(id)) {
        return;
      }
      if (exit === "promoted") {
        this.exits.promote(id, seat, paid);
      } else {
        this.exits.stiff(id, paid);
      }
      return;
    }
    this.firing = true;
    this.audio.duck(LAUNCH_DELAY_MS + 2600);
    this.audio.speak("fire");
    this.trump.shout(LAUNCH_DELAY_MS + 1100);
    this.banner.show("YOU'RE FIRED!", person(id).fired, { now: true, lasts: FIRED_MS });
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
    this.juice.words(Math.max(at.x, 76), at.y - 24, `+${tightMoney(payout)}`, {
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
    this.exits.remark(id, 2000);
  }

  private buyProperty(id: PropertyId): boolean {
    const site = nextSite(this.session.state, id);
    if (!this.session.buyProperty(id)) {
      return false;
    }
    const { state } = this.session;
    const { owned } = state.properties[id];
    const milestone =
      owned === 1 ? FIRSTS[id] : id === "tenement" ? TENEMENT_MILESTONES.get(owned) : undefined;
    if (!milestone) {
      this.audio.speak("buy");
    }
    this.audio.play("buy-property", 0.6);
    this.audio.play("whoosh", 0.35);
    this.country.build(state, id, this.juice, (at) => {
      this.audio.play("build-thud", 0.7);
      this.juice.shake(0.42);
      this.juice.burst(at.x, at.y - 6, {
        frame: this.session.state.mintTier,
        count: 7,
        power: 0.75,
      });
      const { width } = this.scale;
      const label = site.year ? `${site.name}, ${site.year}` : site.name;
      const half = label.length * 3.6;
      this.juice.words(
        Math.min(width - half, Math.max(half, at.x)),
        at.y - 26,
        label.toUpperCase(),
        {
          font: "label",
          tint: PALETTE.gold,
          ms: 1300,
          rise: 24,
          as: "place",
        },
      );
      if (milestone) {
        this.audio.speak(owned === 1 ? `property/${id}` : "tenement-milestone");
      }
      this.celebrate(milestone);
    });
    return true;
  }

  private upgradeProperty(id: PropertyId): boolean {
    const step = this.session.state.properties[id].upgrades;
    if (!this.session.upgradeProperty(id)) {
      return false;
    }
    const { name, text } = FACTS[id].upgrades[step]!;
    this.audio.speak(`property/${id}`);
    this.audio.play("raise", 0.7);
    this.audio.play("fanfare", 0.45);
    this.audio.duck(1500);
    this.country.boast(id, this.juice);
    this.juice.flash(0xff_f2_b0, 0.5, 260);
    this.juice.shake(0.4);
    this.banner.show(name.toUpperCase(), text.toUpperCase());
    return true;
  }

  private closeEra(): boolean {
    const before = this.session.state;
    if (!this.session.closeEra()) {
      return false;
    }
    this.enterEra(before);
    return true;
  }

  /** Closes the curtain on the last era, and opens it on this one. */
  protected enterEra(before: GameState): void {
    const next = this.session.state.era;
    if (next === "trust-fund-kid") {
      return;
    }
    const leavers: ReadonlyArray<Leaver> = staff(before)
      .filter(({ id }) => standing(this.session.state, id) === "gone")
      .map((def) => ({ def, paid: severance(before, def.id) }));
    this.audio.play("mint-upgrade", 0.8);
    this.audio.play("whoosh", 0.8);
    this.audio.duck(9000);
    this.juice.flash(0xff_f2_b0, 0.8, 300);
    this.curtain.play(
      next,
      () => {
        this.decorate();
        this.audio.play("build-thud", 0.8);
        this.audio.speak(TRANSITIONS[next].voice);
      },
      () => {
        this.audio.follow(next);
        this.audio.play("crowd-cheer", 0.7);
        this.audio.play("fanfare", 0.6);
        this.juice.rain([this.session.state.mintTier], 80);
        this.trump.cheer(2400);
        this.sendOff.show(leavers);
      },
    );
  }

  /** Furnishes the room, and dresses everything in it to match. */
  private decorate(): void {
    const { era: id } = this.session.state;
    this.look = id;
    for (const part of [
      this.room,
      this.map,
      this.cash,
      this.cabinet,
      this.eraBar,
      this.shop,
      this.dock,
      this.ticker,
    ]) {
      part.dress(id);
    }
    this.views.dress();
    this.runQuotes();
  }

  protected explainRate(): Tip {
    return TIPS.cashRate(this.session.state);
  }

  protected explainSign(): Tip {
    return TIPS.gilded(this.session.state);
  }

  /** What the building or the state pointed at on the map is. */
  protected explainMap(): Tip {
    const { state } = this.session;
    const { pointed } = this.country;
    if (!pointed) {
      return { title: "", body: "" };
    }
    return "building" in pointed
      ? TIPS.building(state, pointed.building)
      : TIPS.ground(state, pointed.state);
  }

  /** Puts what he said in this era on the ticker, and nothing from any other. */
  private runQuotes(): void {
    const { ticker, session } = this;
    const run = (bank: ReadonlyArray<NewsItem>): void =>
      ticker.run(trumpQuotes(bank, session.state.era));
    run([]);
    void fetchBank().then(run);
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
    this.juice.words(at.x, at.y - 22, `${taking ? "-" : "+"}${tightMoney(Math.abs(amount))}`, {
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
    this.juice.deliver(spot.at, this.cash.point, this.session.state.mintTier);
    this.juice.words(spot.at.x, spot.at.y - 4, `+${tightMoney(rent)}`, {
      font: "label",
      tint: PALETTE.green,
      rise: 20,
      ms: 900,
    });
  }
}
