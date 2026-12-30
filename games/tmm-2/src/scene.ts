import Phaser from "phaser";
import { PALETTE, preloadArt } from "./art/art.ts";
import { drawInterface, drawLooks } from "./art/drawn.ts";
import type { EraId } from "./economy/eras.ts";
import { AudioDirector } from "./audio/director.ts";
import { keepSounding } from "./audio/phone.ts";
import { fetchBank, trumpQuotes } from "./content/news.ts";
import type { NewsItem } from "./content/news.ts";
import { TRANSITIONS } from "./content/story.ts";
import type { Milestone } from "./content/story.ts";
import { TIPS } from "./content/tips.ts";
import { DENOMINATIONS } from "./economy/balance.ts";
import { calledBy, exitOf, leavingOf, partingOf, person } from "./economy/cronies.ts";
import {
  hiredLine,
  canAfford,
  cronyOf,
  denomination,
  DOZE,
  flipCost,
  isAsleep,
  isStill,
  nextDenomination,
  rates,
  secondsLeft,
  severance,
  standing,
  untilStill,
} from "./economy/economy.ts";
import { isHeld } from "./economy/mechanics.ts";
import { reached } from "./economy/eras.ts";
import type { GameState } from "./economy/economy.ts";
import { money, shortMoney, tightMoney } from "./economy/format.ts";
import { Juice } from "./juice/juice.ts";
import type { Point } from "./juice/juice.ts";
import { DOCK, dockButton, layout } from "./layout.ts";
import type { Rect } from "./layout.ts";
import { doneLoading, showProgress } from "./loading.ts";
import { SettingsStore } from "./settings.ts";
import type { Greeting, Stage } from "./stage/stage.ts";
import { Views } from "./stage/views.ts";
import { Session } from "./session.ts";
import { againPage } from "./ui/again-page.ts";
import { Banner } from "./ui/banner.ts";
import { Bubble } from "./ui/bubble.ts";
import type { ShopButton } from "./ui/button.ts";
import { CashReadout } from "./ui/cash.ts";
import { Curtain } from "./ui/curtain.ts";
import { Dock } from "./ui/dock.ts";
import type { DockButton } from "./ui/dock.ts";
import { EraBar } from "./ui/era-bar.ts";
import { Dusk } from "./ui/dusk.ts";
import { Exits } from "./ui/exits.ts";
import { Floor } from "./ui/floor.ts";
import { Guide } from "./ui/guide.ts";
import { Hush } from "./ui/hush.ts";
import type { Nudge, Spot } from "./ui/guide.ts";
import { changelogPage } from "./ui/changelog-page.ts";
import { keysPage } from "./ui/keys-page.ts";
import { Letter } from "./ui/letter.ts";
import { Lineup } from "./ui/lineup.ts";
import { Overlays } from "./ui/overlays.ts";
import type { OverlayId } from "./ui/overlays.ts";
import { Room } from "./ui/room.ts";
import { openSaveBox } from "./ui/save-box.ts";
import { settingsPage } from "./ui/settings-page.ts";
import { Shop } from "./ui/shop.ts";
import { Ticker } from "./ui/ticker.ts";
import { Tips } from "./ui/tips.ts";
import { Trump } from "./ui/trump.ts";

import { above, after, below, besideRow } from "./ui/guide.ts";
import { EraMap } from "./map/map.ts";
import { MapPlay } from "./map/play.ts";
import achievements from "./mechanics/achievements/view.ts";
import { cronies } from "./mechanics/cronies/model.ts";
import { arrivals } from "./mechanics/cronies/view.ts";
import { isReady, posting as his } from "./mechanics/posting/model.ts";
import { phoneSpot } from "./mechanics/posting/spot.ts";
import posting from "./mechanics/posting/view.ts";
import { receipts } from "./mechanics/reading/book.ts";
import { reading, warnUnsaved } from "./mechanics/reading/model.ts";
import { moments } from "./mechanics/reading/view.ts";
import type { Moments } from "./mechanics/reading/view.ts";
import { furniture } from "./mechanics/second-term/room.ts";
import { secondTerm } from "./mechanics/second-term/slot.ts";
import secondTermView from "./mechanics/second-term/view.ts";
import statistics from "./mechanics/statistics/view.ts";
import visitors from "./mechanics/visitors/view.ts";
import { forSale, hiddenOf, works } from "./mechanics/works/model.ts";
import { lesson, rowsOf } from "./mechanics/works/offers.ts";
import type { Mystery, Offer } from "./mechanics/works/offers.ts";
import { preloadWorks } from "./mechanics/works/pictures.ts";
import { linesOf, stock } from "./mechanics/works/rows.ts";
import { groupsOf } from "./mechanics/works/things.ts";
import worksView from "./mechanics/works/view.ts";
import { fameLine, fameTip, groupTip, mapTip, rateTip, signTip } from "./mechanics/works/words.ts";
import { openEras } from "./playtest/switch-eras.ts";

const HOVERS = !matchMedia("(hover: none)").matches;
const VERB = HOVERS ? "CLICK" : "TAP";
/** Alone for this many seconds, he hums another tune, and thinks aloud before he nods off. */
const ALONE = 10;
/** While he sleeps, the bar of small buttons and what it opens still work and stay lit. False puts them to sleep with him. */
const BAR_STAYS_AWAKE = true;
const RENT_MS = 1600;
/** The numbers off each click take turns, so that none lands on the last. */
const COLUMNS = [-34, 38, 2, -58, 62];
/** He says "You're fired" first. Then the cannon. */
const LAUNCH_DELAY_MS = 620;
/** Once he has said something about somebody who turned up, he says something else if they are hired this soon after. */
const GREETED_MS = 90_000;
/** Enough to know what a click does. */
const CLICKS = 3;
/** Milliseconds without spending anything, with money for more of what he has, before he is shown where it goes. */
const DITHERS = 8000;
/** The last seconds before somebody flips are counted out loud. */
const COUNTDOWN = 10;
/** Excitement that sets off a frenzy line, and how far it must fall before the next one. */
const FRENZY = { at: 0.9, over: 0.4 };

const say = (at: Nudge["at"], says: string, afterMs: number, spot: Spot | null) => ({
  nudge: { at, says, afterMs },
  spot,
});

/** Turns the state of the game into what is on the screen, and presses into changes of the state. */
export class GameScene extends Phaser.Scene {
  private readonly session = new Session();
  private readonly settings = new SettingsStore();
  private floor!: Floor;
  private audio!: AudioDirector;
  private juice!: Juice;
  private room!: Room;
  private look!: EraId;
  private trump!: Trump;
  private bubble!: Bubble;
  private cash!: CashReadout;
  private map!: EraMap;
  private mapPlay!: MapPlay;
  private lineup!: Lineup;
  private ticker!: Ticker;
  private banner!: Banner;
  private letter!: Letter;
  private exits!: Exits;
  private curtain!: Curtain;
  private guide!: Guide;
  private dusk!: Dusk;
  private hush!: Hush;
  private asleep = false;
  /** Where the buttons are that still work while he is asleep. */
  private bar: ReadonlyArray<Rect> = [];
  private tips!: Tips;
  private mintButton!: ShopButton;
  /** What ends the era: still hidden, or for sale since a moment ago with nobody having seen it yet. */
  private last: "hidden" | "due" | null = null;
  private shop!: Shop;
  private dock!: Dock;
  private eraBar!: EraBar;
  private overlays!: Overlays;
  private views!: Views;
  private moments!: Moments;
  /** Whom he has just said something about as they turned up, and when. */
  private readonly greeted = new Map<string, Greeting>();
  private rentMs = 0;
  private started = false;
  private frenzied = false;
  /** The player knows that the last save failed. */
  private warned = false;
  /** Another tab has the game now. */
  private aside = false;
  /** He has skipped to this era, and the curtain is about to open on it. */
  private arriving = false;
  /** Which column the next click's number goes up. */
  private column = 0;

  /** Lets a playtester choose an era to start. Null once the game is no longer an alpha. */
  private readonly switchEras = PLAYTEST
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
    preloadWorks(this);
  }

  create(): void {
    this.started = false;
    this.asleep = false;
    this.greeted.clear();
    this.floor = new Floor();
    drawInterface(this);
    drawLooks(this);
    this.session.load();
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
    this.bubble = new Bubble(this, this.trump);
    this.cash = new CashReadout(this, this.look);
    this.juice.keepClear = () => [
      this.cash.bounds,
      layout(this.scale.width, this.scale.height).ticker,
    ];
    this.cash.snap(this.session.state.cash);
    this.map = new EraMap(this, this.look);
    this.map.restore(this.session.state);
    this.tips = new Tips(this);
    this.tips.card = () => this.floor.bounds;
    this.tips.add(
      { bounds: () => this.cash.rateBounds, tip: () => rateTip(this.session.state) },
      { bounds: () => this.cash.fameBounds, tip: () => fameTip(this.session.state) },
      { bounds: () => this.map.signShown, tip: () => signTip(this.session.state) },
      {
        bounds: () => this.map.pointed?.area ?? null,
        find: (point) => this.map.find(point),
        tip: () =>
          this.map.pointed
            ? mapTip(this.session.state, this.map.pointed.thing)
            : { title: "", body: "" },
      },
    );
    this.lineup = new Lineup(this, this.audio, this.tips, this.session.state, {
      hire: (id) => this.hire(id),
      raise: (id) => this.raise(id),
      fire: (id) => void this.fire(id),
      refuse: ({ x, y }, why) => this.juice.words(x, y, why, { font: "label", ms: 1300, rise: 14 }),
      calm: () => this.settings.now.reducedMotion,
    });
    this.lineup.onWithdraw = (at) => this.withdrawal(at);
    this.ticker = new Ticker(this);
    this.banner = new Banner(this);
    this.exits = new Exits({
      scene: this,
      audio: this.audio,
      juice: this.juice,
      banner: this.banner,
      lineup: this.lineup,
      trump: this.trump,
      money: () => ({ frame: this.session.state.mintTier, till: this.cash.point }),
    });
    this.letter = new Letter(this, () => this.settings.now.reducedMotion);
    this.letter.onStamp = () => {
      this.audio.play("build-thud", 0.8);
      this.juice.shake(0.5);
    };
    this.guide = new Guide(this, () => this.settings.now.reducedMotion);
    this.dusk = new Dusk(this);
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
        () => this.overlays.show("again"),
        HOVERS ? () => this.overlays.show("keys") : null,
        this.switchEras,
      ),
    );
    const { page, ...asks } = againPage(
      this,
      () => this.overlays.show("settings"),
      () => this.startOver(),
    );
    this.overlays.fill("again", page, asks);
    this.overlays.fill(
      "keys",
      keysPage(this, () => this.session.state.era),
    );
    this.overlays.fill("changelog", changelogPage(this, this.audio));
    this.createButtons();
    this.createDock();
    this.hush = new Hush(this, [this.trump.zone, ...(BAR_STAYS_AWAKE ? this.dock.zones : [])]);
    const stage = this.stage();
    this.views = this.makeViews(stage);
    this.mapPlay = new MapPlay(stage, {
      covered: () => this.covered,
      story: (id, pointer) => this.moments.open(id, pointer),
    });
    this.decorate();
    this.views.open();
    this.audio.follow(this.session.state.era);
    this.place();
    this.bindKeys();
    this.listen();
    this.greet();
    this.juice.keepRightOf = () => this.phoneAt();
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => this.mapPlay.press(pointer));
    document.body.dataset.ready = "true";
    doneLoading();
  }

  private makeShop(): Shop {
    return new Shop(this, this.audio, this.tips, this.session.state, {
      tabs: (state) =>
        groupsOf(state.era).map((group) => ({
          label: group.toUpperCase(),
          tip: groupTip(state.era, group),
          rows: linesOf(state, group),
        })),
      empty: "NONE FOR NOW",
      lesson: () => {
        const { state } = this.session;
        return !HOVERS && !reading.of(state).held;
      },
    });
  }

  private makeViews(stage: Stage): Views {
    receipts(stage);
    this.moments = moments(stage, (place, which) => {
      switch (place) {
        case "thing":
          return this.map.boundsOf(which);
        case "crony":
          return this.lineup.boundsOf(which);
        case "state":
          return { ...this.map.locate(which), width: 0, height: 0 };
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
      works: worksView,
      [secondTerm.id]: secondTermView,
      [cronies.id]: arrivals,
      [reading.id]: () => this.moments.view,
    });
  }

  private hint(): { nudge: Nudge; spot: Spot | null } | null {
    const { state } = this.session;
    if (works.of(state).open) {
      return null;
    }
    if (isReady(state) && his.of(state).posts === 0) {
      const phone = this.phoneAt();
      return phone && say("phone", "POST IT", 500, below(phone));
    }
    const speaks = this.bubble.bounds !== null;
    const him: Spot = speaks ? this.trump.shoulder : { ...this.trump.chest, way: "up" };
    const upright = this.scale.height > this.scale.width;
    const point = (tab: number, what: number | ShopButton, has = false): Spot | null => {
      const way = this.shop.way(tab, what);
      if (!way || !upright) {
        return way && besideRow(way.at, this.lineup.crowd);
      }
      const spot = after(way.at, this.trump.tie);
      if (way.to === "tab") {
        return { ...spot, frame: way.at, silent: true };
      }
      // Beside what he has are his phone, his face and his hands, so nothing but the row lights up. The same goes for whatever he is saying.
      return has || speaks ? { ...spot, frame: way.at, silent: true } : spot;
    };
    const { tab: open } = this.shop;
    const lists = groupsOf(state.era).map((group) => rowsOf(state, group));
    const rows = lists[open]!;
    const canPay = (row: Offer | Mystery): boolean =>
      row.how !== "mystery" && canAfford(state, row.price);
    const ready = rows.some((row) => row.how === "new" && canPay(row));
    const ends = rows.some((row) => row.thing.kind === "finale" && canPay(row));
    const { done, more, told } = works.of(state);
    const sight = this.shop.sight(open);
    // One that is in sight if any of those will do. If not the list moves, but never away from something new that he can pay for. If there is none on this tab, another lights up.
    const near = sight && lesson(state, rows.slice(sight.from, sight.to));
    const row = near !== null ? sight!.from + near : ready ? null : lesson(state, rows);
    const tab =
      row !== null || ready ? open : lists.findIndex((each) => lesson(state, each) !== null);
    const upgrade = (afterMs: number) => {
      if (tab < 0 || (row === null && tab === open)) {
        return null;
      }
      // It waits all over again whenever he has spent something.
      const spent = [told, state.mintTier, Object.keys(state.cronies).length].join();
      const { nudge, spot } = say(
        `more ${spent}`,
        "OR MORE OF THIS",
        afterMs,
        point(tab, row ?? 0, true),
      );
      return { nudge: { ...nudge, bring: () => this.shop.bring(tab, row ?? 0) }, spot };
    };
    if (state.era !== "trust-fund-kid") {
      return ends ? null : upgrade(DITHERS);
    }
    if (state.clicks < CLICKS) {
      return say("him", state.clicks === 0 ? `${VERB} YOURSELF` : "AGAIN", 700, him);
    }
    if (done.length === 0) {
      const cheapest = rows.findLastIndex(({ how }) => how === "new");
      return ready ? say("tenement", "BUY IT", 600, point(0, cheapest)) : null;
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
      return say("mint", "BIGGER MONEY", 3500, point(0, this.mintButton));
    }
    return ends ? say("signature", "MOVE UP IN LIFE", 4000, point(0, 0)) : upgrade(DITHERS);
  }

  /** What ends the era has just come up for sale. It is shown once its row is in sight. */
  private unveil(): void {
    const { state } = this.session;
    if (hiddenOf(state)) {
      this.last = "hidden";
      return;
    }
    const [last] = forSale(state, "build");
    if (this.last === null || last?.kind !== "finale") {
      this.last = null;
      return;
    }
    this.last = "due";
    if (this.covered) {
      return;
    }
    const lot = this.shop.at(0);
    const tab = groupsOf(state.era).indexOf(last.group);
    if (!lot || this.shop.way(tab, 0)?.to !== "button") {
      this.shop.bring(tab, 0);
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

  /** Where his phone is, once he has one. */
  private phoneAt(): Rect | null {
    const { width, height } = this.scale;
    return reached(this.look, "apprentice")
      ? phoneSpot(layout(width, height).trump, this.trump)
      : null;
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
    const letGo =
      "context" in this.sound
        ? keepSounding(this.sound.context, () => this.audio.audible)
        : (): void => {};
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, place);
      this.game.events.off(Phaser.Core.Events.HIDDEN, save);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("storage", checkTab);
      letGo();
      this.sound.removeAll();
    });
  }

  private stage(): Stage {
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
      hush: this.hush,
      dusk: this.dusk,
      shop: this.shop,
      overlays: this.overlays,
      map: this.map,
      trump: this.trump,
      bubble: this.bubble,
      settings: this.settings.now,
      crossed: { x: 0, y: 0 },
      landed: null,
      arrived: null,
      greeted: this.greeted,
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
      note: (change) => session.note(change),
      poke: ({ x, y }) => this.withdraw(x, y),
      restart: () => this.startOver(),
    };
  }

  /** Says so once when the browser will not save, and stands aside for a newer tab. */
  private checkSave(): void {
    const { unsaved, displaced } = this.session;
    if (unsaved && !this.warned) {
      this.banner.show("NOT SAVED");
      this.session.note(warnUnsaved);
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

  /** Whether a card is covering the game. Nobody leaves behind one. */
  private get covered(): boolean {
    return (
      !this.started ||
      this.letter.open ||
      this.overlays.open ||
      this.curtain.open ||
      this.views.covering
    );
  }

  override update(_time: number, delta: number): void {
    const before = this.session.state;
    this.run(before, delta);
    const { state } = this.session;
    this.mapPlay.update(before);
    this.unveil();
    for (const { x, y } of this.room.furnish(furniture(state), this.look === state.era)) {
      this.juice.ring(x, y, 30, PALETTE.gold);
      this.juice.burst(x, y, { frame: state.mintTier, count: 5, power: 0.5 });
    }
    if (state.era !== before.era) {
      this.enterEra();
    }
  }

  private run(before: GameState, delta: number): void {
    this.session.tick({
      watching: !this.covered,
      dozes: !this.curtain.open && !this.views.covering,
    });
    if (this.session.slept) {
      this.juice.clear();
    }
    this.checkSave();
    const { state } = this.session;
    const income = rates(state);
    const still = isStill(state);
    const asleep = isAsleep(state);
    /** Everything that goes on by itself stops when he does. */
    const flow = asleep ? 0 : delta;
    this.juice.update(delta);
    this.cash.update(delta, state.cash, still ? 0 : income.perSecond, {
      fame: fameLine(state),
      stopped: still,
    });
    const idle = state.idle > ALONE;
    const left = isHeld(state) ? Infinity : untilStill(state);
    this.audio.update(delta, { clicks: state.clicks, asleep });
    if (left <= DOZE.shows) {
      this.audio.prepare("woken");
    } else if (idle && !this.covered) {
      this.audio.speak("idle");
    }
    this.quiet(asleep);
    this.lineup.show(state);
    this.eraBar.show(state);
    this.map.show(state);
    this.curtain.update(delta);
    this.shop.refresh(state);
    this.overlays.update(delta);
    this.dock.update();
    this.tips.enabled = !this.covered;
    this.tips.update(delta);
    this.noticeLeavers(before);
    this.banner.update(delta, this.beingRead);
    this.views.update(flow, delta);
    this.keepFloor(delta);
    if (this.juice.frozen) {
      return;
    }
    this.trump.update(delta, this.settings.now.reducedMotion, this.audio.voice, left);
    this.bubble.update(delta, this.audio, {
      asleep,
      covered: this.covered,
      swept: this.curtain.open || this.views.covering,
      calm: this.settings.now.reducedMotion,
    });
    this.dusk.show(asleep, this.settings.now.reducedMotion);
    this.shop.update(delta);
    this.ticker.update(flow);
    if (!this.started) {
      return;
    }
    this.pointOut(delta, asleep);
    this.lineup.update(delta, still);
    if (!still) {
      this.collectRent(delta, income.mechanics[works.id] ?? 0);
    }
  }

  /** Asleep, nothing answers but him and the bar. What is there only while it is pointed at goes. What is there to be read stays. */
  private quiet(asleep: boolean): void {
    this.hush.show(asleep);
    if (asleep === this.asleep) {
      return;
    }
    this.asleep = asleep;
    this.tips.limit(asleep ? this.bar : null);
    if (asleep) {
      this.shop.halt();
    }
  }

  /** Whatever is open to be read, which nothing else may be half behind. */
  private get beingRead(): ReadonlyArray<Rect> {
    return [this.tips.bounds, this.tips.card()].filter((each) => each !== null);
  }

  /** Shows somebody new what to press next, and anybody how to wake him. */
  private pointOut(delta: number, asleep: boolean): void {
    const { width, height } = this.scale;
    const wake = {
      nudge: { at: "asleep", says: "WAKE HIM UP", afterMs: 900, inTheDark: true },
      spot: this.trump.wakeSpot(layout(width, height).ticker.y, this.bubble.bounds !== null),
    };
    const next = this.covered ? null : asleep ? wake : this.hint();
    this.guide.update(delta, next && next.nudge, next && next.spot, this.beingRead);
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
    document.body.dataset.card = floor.taken ? "dilemma" : "";
  }

  /** Spots anyone who has turned since the last frame, or who has just left by themselves. */
  private noticeLeavers(before: GameState): void {
    const { state } = this.session;
    if (!this.started || state.era !== before.era) {
      return;
    }
    for (const id of before.working) {
      const now = standing(state, id);
      if (!state.working.includes(id)) {
        const first = this.isFirst(before, id);
        const really = first ? leavingOf(person(id), state.era) : undefined;
        const flips = !["fall", "stiffed"].includes(exitOf(person(id)));
        this.exits.leave(id, really, flips ? flipCost(before, id) : 0, first);
      } else if (now === "turned" && standing(before, id) === "loyal") {
        this.warn(id);
      } else if (now === "turned") {
        this.tickDown(secondsLeft(before, id), secondsLeft(state, id));
      }
    }
  }

  /** Whether they had yet to leave in this era. Only then does he have anything to say about it. */
  private isFirst(before: GameState, id: string): boolean {
    return before.gone.every((each) => each.id !== id);
  }

  /** Somebody has turned on him. */
  private warn(id: string): void {
    const { x, y } = this.lineup.head(id);
    const [news] = partingOf(person(id), this.session.state.era).turned ?? [];
    this.audio.duck(1500);
    this.audio.play("turn", 0.8);
    this.juice.shake(0.35);
    this.juice.ring(x, y, 70, PALETTE.red);
    if (news) {
      this.banner.show(news);
    }
  }

  /** The last seconds can be heard. */
  private tickDown(was: number, now: number): void {
    const second = Math.ceil(now);
    if (second !== Math.ceil(was) && second > 0 && second <= COUNTDOWN) {
      this.audio.play("coin-land", 0.4, 1 + (COUNTDOWN - second) * 0.06);
    }
  }

  private createButtons(): void {
    this.shop = this.makeShop();
    this.sellMint();
    stock(this.shop, this.session, this.audio);
  }

  private sellMint(): void {
    this.mintButton = this.shop.add({
      fixed: true,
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
            brief: {
              price: tightMoney(next.price),
              detail: `${tightMoney(next.value)}/${VERB}`,
            },
            progress: Math.max(0, state.cash / next.price),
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

  private createDock(): void {
    const { settings, audio, overlays } = this;
    const opens = (frame: number, id: OverlayId): DockButton => ({
      frame,
      isOn: () => true,
      press: () => overlays.show(id),
      unread: () => overlays.unread(id),
    });
    this.dock = new Dock(this, this.tips, {
      receipts: {
        ...opens(12, "receipts"),
        tip: {
          title: "Receipts",
          body: "Everything you bought, everything you decided, and how everybody left. It keeps, so you can miss things.",
        },
      },
      achievements: opens(4, "achievements"),
      statistics: opens(6, "statistics"),
      sound: {
        frame: 0,
        isOn: () => settings.now.soundOn,
        press: () => {
          settings.flip("soundOn");
          audio.hush();
          audio.play("ui-press", 0.5);
        },
      },
      music: {
        frame: 2,
        isOn: () => settings.now.musicOn,
        press: () => {
          settings.flip("musicOn");
          audio.play("ui-press", 0.5);
        },
      },
      settings: opens(8, "settings"),
      changelog: {
        ...opens(10, "changelog"),
        tip: { title: "What's New", body: "What has changed in how you play, newest first." },
      },
    });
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

  /** Back to the first era, with what each mechanic keeps. */
  private startOver(): void {
    // Once this scene has stopped, so that nothing on it has to show a run it was not made for.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.session.restart());
    this.scene.restart();
  }

  private place(): void {
    const { width, height } = this.scale;
    const spots = layout(width, height);
    this.room.place(spots);
    this.trump.place(spots.trump);
    this.bubble.place(spots);

    this.cash.place(spots.cash);
    this.bar = BAR_STAYS_AWAKE ? DOCK.map((id) => dockButton(spots.dock, id)) : [];
    // On a phone the row is right over his head and the shop beside him, and a button half in the light looks as if it could be pressed.
    const dark =
      height > width
        ? [
            { ...spots.cronies, x: 0, width },
            { ...spots.shop, x: 0 },
          ]
        : [];
    this.dusk.place(this.trump.lamp, [this.cash.bounds, spots.ticker, ...this.bar], dark);
    this.hush.place(width, height);
    if (this.asleep) {
      this.tips.limit(this.bar);
    }
    this.map.place(spots.map);
    this.lineup.place(spots.cronies, spots.croniesFrom);
    this.ticker.place(spots.ticker);
    this.letter.place(width, height);
    if (this.curtain.open) {
      this.curtain.place();
    }
    this.eraBar.place(spots.era);
    // On a phone it is over all of the nameplate and the dock, down to the map.
    if (height > width) {
      this.banner.place(spots.map.y + 1, 43);
    } else {
      this.banner.place(spots.cash.y + spots.cash.height + 34);
    }
    this.shop.place(spots.shop, spots.map);
    this.dock.place(spots.dock);
    this.views.place(spots);
    this.overlays.build();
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
      if (this.overlays.open) {
        if (event.key === "Escape") {
          this.overlays.close();
        } else if (!event.repeat) {
          this.overlays.key(event.key);
        }
        return;
      }
      const key = event.key.toLowerCase();
      if (this.views.covering) {
        this.views.key(key, event.repeat);
        return;
      }
      const wakes = key === " " || key === "enter";
      const asleep = isAsleep(this.session.state);
      if (asleep && !wakes && !(BAR_STAYS_AWAKE && key === "?")) {
        return;
      }
      if (!asleep && this.views.firstKey(key, event.repeat)) {
        return;
      }
      if (wakes && !event.repeat) {
        const { x, y } = this.trump.handPoint;
        this.withdraw(x + (Math.random() - 0.5) * 50, y);
      } else if (key === "?") {
        this.overlays.show("keys");
      } else if (!this.shop.key(key, event.repeat)) {
        const hire = calledBy(key, this.session.state.era);
        if (hire) {
          if (!event.repeat) {
            this.lineup.press(hire.id);
          }
        } else {
          this.views.key(key, event.repeat);
        }
      }
    });
  }

  /** Starts again from what is in the session now. Unless that is a new game, the curtain opens on it as it would on any era. */
  private arrive(): void {
    this.arriving = true;
    this.scene.restart();
  }

  private greet(): void {
    const { arriving } = this;
    this.arriving = false;
    if (arriving && this.session.state.era !== "trust-fund-kid") {
      this.started = true;
      this.audio.startMusic();
      this.enterEra(true);
      return;
    }
    const staged = !this.session.returning;
    const asleep = isAsleep(this.session.state);
    const begin = (): void => {
      if (staged) {
        this.curtain.raise(() => this.trump.enter(this.settings.now.reducedMotion));
        this.audio.play("whoosh", 0.7);
        this.audio.play("crowd-cheer", 0.5);
        this.audio.play("fanfare", 0.5);
      }
      this.started = true;
      this.audio.startMusic();
      if (isAsleep(this.session.state)) {
        return;
      }
      this.audio.speak(this.session.returning ? "welcome-back" : "inherit");
      this.audio.play("news-stinger", 0.5);
      this.juice.rain([this.session.state.mintTier], 40);
      this.trump.cheer(900);
    };
    if (staged) {
      this.curtain.drop();
    }
    this.letter.show(
      {
        staged,
        title: "",
        amount: this.session.returning ? money(this.session.state.cash) : "$413,000,000",
        body: this.session.returning
          ? `Right where you left it. ${asleep ? "You fell asleep, and nothing has come in since." : "The accountants checked."}`
          : `You are Donald Trump. Father has left you a trust fund. ${VERB === "TAP" ? "Tap" : "Click"} it until money comes out.`,
        action: this.session.returning ? "BACK TO WORK" : `${VERB} TO INHERIT`,
      },
      begin,
    );
  }

  private withdraw(x: number, y: number): void {
    if (this.covered) {
      return;
    }
    const { state } = this.session;
    const { perClick } = rates(state);
    const first = state.lifetimeEarned === 0;
    const woken = isAsleep(state);
    this.session.click();
    this.trump.poke(x);
    if (woken) {
      this.trump.wake(this.settings.now.reducedMotion);
      this.audio.play("whoosh", 0.6);
      this.juice.shake(0.4);
    }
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
    if (woken) {
      this.audio.speak("woken");
    } else if (excitement > FRENZY.at && !this.frenzied) {
      this.frenzied = this.audio.speak("frenzy") !== null;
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
    this.banner.show("SELF-MADE MAN!");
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
    this.banner.show(face.name.toUpperCase());
    if (face.kind === "bill") {
      this.audio.play("crowd-cheer", 0.7);
    }
    return true;
  }

  private hire(id: string): boolean {
    const before = this.session.state;
    const known = cronyOf(before, id).served > 0;
    if (!this.session.hire(id)) {
      return false;
    }
    this.lineup.show(this.session.state);
    const { bark, they } = person(id);
    const { x, y } = this.lineup.head(id);
    this.lineup.arrive(id);
    this.audio.play("hire", 0.6);
    this.juice.ring(x, y, 60);
    this.juice.burst(x, y, { frame: this.session.state.mintTier, count: 18, power: 0.8 });
    const back = they === "they" ? "THEY'RE BACK!" : `${they.toUpperCase()}'S BACK!`;
    this.juice.words(x + 10, y - 30, known ? back : "HIRED!", { tint: PALETTE.gold });
    this.juice.shake(0.25);
    if (this.isFirst(before, id)) {
      const met = this.greeted.get(id);
      if (met && this.time.now - met.at < GREETED_MS) {
        this.audio.speak(they === "he" ? "hire" : "cronies/hers", met.clip);
      } else {
        this.audio.speak(bark);
      }
      this.celebrate(hiredLine(person(id)));
    }
    return true;
  }

  private raise(id: string): boolean {
    if (!this.session.raise(id)) {
      return false;
    }
    this.lineup.show(this.session.state);
    const { x, y } = this.lineup.head(id);
    this.lineup.act(id);
    this.audio.play("raise", 0.6);
    this.juice.ring(x, y, 34);
    this.juice.burst(x, y, { frame: this.session.state.mintTier, count: 8, power: 0.8 });
    this.juice.words(x + 10, y - 30, `RAISE ${cronyOf(this.session.state, id).raises}`, {
      tint: PALETTE.gold,
    });
    return true;
  }

  /** The best moment in the game: the line, a beat, then everything goes off at once. It is paid at once, so it cannot come too late. */
  private fire(id: string): boolean {
    const { state } = this.session;
    const turned = standing(state, id) === "turned";
    const first = this.isFirst(state, id);
    const paid = severance(state, id);
    const at = this.lineup.head(id);
    if (!this.session.fire(id)) {
      return false;
    }
    this.lineup.show(this.session.state);
    const exit = exitOf(person(id));
    if (exit === "promoted") {
      this.exits.promote(id, paid, first);
      return true;
    }
    if (exit === "stiffed") {
      this.exits.stiff(id, paid, first);
      return true;
    }
    this.lineup.condemn(id);
    this.audio.duck(LAUNCH_DELAY_MS + 2600);
    this.audio.speak("fire");
    this.trump.shout(LAUNCH_DELAY_MS + 1100);
    this.banner.show("YOU'RE FIRED!");
    this.juice.shake(0.4);
    this.juice.flash(0xff_3a_2a, 0.35, 260);
    this.time.delayedCall(LAUNCH_DELAY_MS, () => this.launch(id, at, { paid, turned, first }));
    return true;
  }

  private launch(
    id: string,
    at: Point,
    { paid, turned, first }: { paid: number; turned: boolean; first: boolean },
  ): void {
    const { mintTier } = this.session.state;
    this.audio.play("fired", 0.9);
    this.lineup.eject(id);
    this.juice.hitPause(170);
    this.juice.flash(0xff_3a_2a, 0.85, 420);
    this.juice.shake(1);
    this.juice.ring(at.x, at.y, 140, PALETTE.red);
    this.juice.burst(at.x, at.y, {
      frame: mintTier,
      count: turned ? 90 : 26,
      power: 1.7,
      spread: 1.6,
      target: this.cash.point,
    });
    this.juice.words(Math.max(at.x, 90), at.y - 24, `+${tightMoney(paid)}`, {
      tint: PALETTE.green,
      scale: turned ? 2 : 1.2,
      ms: 1900,
      rise: 16,
    });
    if (turned) {
      this.time.delayedCall(650, () => {
        this.audio.play("jackpot", 0.6);
        this.audio.play("crowd-cheer", 0.5);
        this.juice.rain([mintTier], 90);
        this.trump.cheer(1800);
      });
    }
    this.exits.remark(id, 2000, first);
  }

  /** Closes the curtain on the last era, and opens it on this one. */
  private enterEra(shut = false): void {
    const next = this.session.state.era;
    if (next === "trust-fund-kid") {
      return;
    }
    this.audio.play("mint-upgrade", 0.8);
    this.audio.play("whoosh", 0.8);
    this.audio.duck(9000);
    this.juice.flash(0xff_f2_b0, 0.8, 300);
    this.curtain.play(
      next,
      () => {
        this.decorate();
        this.audio.play("build-thud", 0.8);
        this.audio.hush();
      },
      () => {
        this.audio.speak(TRANSITIONS[next].voice);
        this.audio.follow(next);
        this.audio.play("crowd-cheer", 0.7);
        this.audio.play("fanfare", 0.6);
        this.juice.rain([this.session.state.mintTier], 80);
        this.trump.cheer(2400);
      },
      shut,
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
      this.lineup,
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

  /** Puts what he said in this era on the ticker, and nothing from any other. */
  private runQuotes(): void {
    const { ticker, session } = this;
    const run = (bank: ReadonlyArray<NewsItem>): void =>
      ticker.run(trumpQuotes(bank, session.state.era));
    run([]);
    void fetchBank().then(run);
  }

  private celebrate([news]: Milestone): void {
    this.banner.show(news);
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
    const { withdrawal } = rates(state);
    this.audio.play("withdrawal", 0.3);
    const bills = Math.min(8, Math.ceil(withdrawal / denomination(state).value));
    for (let i = 0; i < bills; i++) {
      this.juice.deliver(at, this.cash.point, state.mintTier);
    }
    this.juice.words(at.x, at.y - 22, `+${tightMoney(withdrawal)}`, {
      font: "label",
      tint: PALETTE.green,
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
    this.juice.deliver(spot.at, this.cash.point, this.session.state.mintTier);
    this.juice.words(spot.at.x, spot.at.y - 4, `+${tightMoney(rent)}`, {
      font: "label",
      tint: PALETTE.green,
      rise: 20,
      ms: 900,
    });
  }
}
