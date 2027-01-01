import { fileURLToPath } from "node:url";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { build } from "vite-plus";
import type { GameState } from "../../src/economy/economy.ts";
import { centerOf } from "../../src/layout.ts";
import type { DockId, Rect } from "../../src/layout.ts";
import { NOW, ZONE } from "./now.ts";
import type { Size } from "./sizes.ts";
import type { Save } from "./staging.ts";

/** What the game says about itself, on the page and in its save. */
export interface Seen {
  state: GameState;
  /** Whether a card with a decision is up. */
  card: boolean;
  /** The story that is open, and the moments that are up, each by its name. */
  story: string;
  moments: ReadonlyArray<string>;
  /** What is on the strip of receipts, the one he reads first. */
  strip: ReadonlyArray<string>;
  /** Who has just turned up. */
  arrived: string;
  /** Everybody in the row, and how they stand: "roy-cohn/turned". */
  room: ReadonlyArray<string>;
  /** What the bubble under his chin says. */
  says: string;
}

/** The script that takes over the page, as the browser reads it. */
export async function stopwatch(): Promise<string> {
  const built = await build({
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      target: "esnext",
      lib: {
        entry: fileURLToPath(new URL("stopwatch.ts", import.meta.url)),
        formats: ["iife"],
        name: "taken",
      },
    },
  });
  const chunk = [built].flat().flatMap((each) => ("output" in each ? each.output : []))[0];
  if (chunk?.type !== "chunk") {
    throw new Error("stopwatch.ts did not build.");
  }
  return chunk.code;
}

/** A place for games of one size, each of which starts from its own save. */
export async function room(
  browser: Browser,
  { width, height, ratio, touch }: Size,
  script: string,
  zone = ZONE,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: ratio,
    hasTouch: touch,
    isMobile: touch,
    timezoneId: zone,
    locale: "en-US",
  });
  await context.addInitScript({ content: script });
  return context;
}

const at = (all: string | undefined): ReadonlyArray<string> =>
  (all ?? "").split(" ").filter(Boolean);

/** The names at the front of each: "thing/mar-a-lago@12,40" is only the first part. */
const namesIn = (all: string | undefined): ReadonlyArray<string> =>
  at(all).map((each) => each.split("@")[0] ?? "");

/** A game on a page, whose time passes only in `play`. Every place is in the game's own pixels. */
export class Game {
  readonly errors: Array<string> = [];
  readonly page: Page;
  readonly size: Size;

  private constructor(page: Page, size: Size) {
    this.page = page;
    this.size = size;
    page.on("pageerror", (error) => this.errors.push(error.message));
  }

  /** Opens a build of the game at `url` with a save, or with none. */
  static async open(
    context: BrowserContext,
    {
      url,
      size,
      save,
      says,
    }: {
      url: string;
      size: Size;
      save: Save | null;
      says?: readonly [was: string, now: string] | undefined;
    },
  ): Promise<Game> {
    const game = new Game(await context.newPage(), size);
    const raw = save && JSON.stringify({ version: 1, savedAt: NOW, state: save });
    await game.page.addInitScript((staged) => {
      if (location.protocol === "http:") {
        localStorage.clear();
        if (staged) {
          localStorage.setItem("tmm2.game", staged);
        }
      }
    }, raw);
    if (says) {
      let found = false;
      await game.page.route("**/*.js", async (route) => {
        const response = await route.fetch();
        const code = await response.text();
        found ||= code.includes(says[0]);
        await route.fulfill({ response, body: code.replaceAll(...says) });
      });
      game.page.once("load", () => {
        if (!found) {
          game.errors.push(`The game does not say "${says[0]}" anywhere.`);
        }
      });
    }
    await game.page.goto(url);
    await game.page.evaluate(() => window.stopwatch.ready());
    return game;
  }

  get spots(): Size["spots"] {
    return this.size.spots;
  }

  async play(seconds: number): Promise<void> {
    await this.page.evaluate((ms) => window.stopwatch.run(ms), seconds * 1000);
  }

  async press(key: string, times = 1): Promise<void> {
    for (let i = 0; i < times; i++) {
      await this.page.keyboard.press(key);
      await this.play(times > 1 ? 0.06 : 0);
    }
  }

  private onPage(where: Rect): [x: number, y: number] {
    const { x, y } = centerOf(where);
    const zoom = this.size.scale / this.size.ratio;
    return [x * zoom, y * zoom];
  }

  /** Presses the middle of something with a finger or the mouse, whichever this size has. */
  async tap(where: Rect): Promise<void> {
    const spot = this.onPage(where);
    await (this.size.touch ? this.page.touchscreen.tap(...spot) : this.page.mouse.click(...spot));
    await this.play(0);
  }

  /** Points at something with the mouse, or holds a finger on it, to ask what it is. */
  async ask(where: Rect): Promise<void> {
    const [x, y] = this.onPage(where);
    if (this.size.touch) {
      const session = await this.page.context().newCDPSession(this.page);
      const touchPoints = [{ x, y }];
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
    } else {
      await this.page.mouse.move(x, y);
    }
    await this.play(0.6);
  }

  /** Turns the wheel over something, or drags it with a finger, by so many pixels. A trackpad turns it in many small steps. */
  async scroll(where: Rect, by: number, steps = 1): Promise<void> {
    const [x, y] = this.onPage(where);
    if (this.size.touch) {
      const session = await this.page.context().newCDPSession(this.page);
      const touch = async (type: "touchStart" | "touchMove" | "touchEnd", to?: number) => {
        const touchPoints = to === undefined ? [] : [{ x, y: to }];
        await session.send("Input.dispatchTouchEvent", { type, touchPoints });
        await this.play(0.05);
      };
      await touch("touchStart", y);
      for (let i = 1; i <= 5; i++) {
        await touch("touchMove", y - (by * i) / 5);
      }
      await touch("touchEnd");
    } else {
      await this.page.mouse.move(x, y);
      for (let i = 0; i < steps; i++) {
        await this.page.mouse.wheel(0, by / steps);
        await this.play(steps > 1 ? 0.016 : 0);
      }
      // What is under it would explain itself.
      await this.page.mouse.move(0, 0);
    }
    await this.play(0.5);
  }

  /** Presses a button of the bar. */
  async open(id: DockId): Promise<void> {
    const buttons = at(await this.page.evaluate(() => document.body.dataset["dock"]));
    const [, x, y] = buttons.map((each) => each.split(",")).find(([name]) => name === id) ?? [];
    await this.tap({ x: Number(x), y: Number(y), width: 0, height: 0 });
    await this.play(0.5);
  }

  /** Where the game says that something is, by the name it has there. Each may give a second place. */
  private async placeOf(
    list: "moments" | "room" | "strip",
    name: string,
    second = false,
  ): Promise<Rect> {
    const all = at(await this.page.evaluate((id) => document.body.dataset[id], list));
    const [, ...places] = all.map((each) => each.split("@")).find(([id]) => id === name) ?? [];
    const [x, y] = (places[second ? 1 : 0] ?? "").split(",").map(Number);
    if (x === undefined || y === undefined) {
      throw new Error(`There is no place given for ${name}. What is there is ${all.join(" ")}.`);
    }
    return { x, y, width: 0, height: 0 };
  }

  /** Presses MORE on a moment. */
  async more(moment: string): Promise<void> {
    await this.tap(await this.placeOf("moments", moment, true));
    await this.play(0.5);
  }

  /** Presses MORE on the receipt he is reading. */
  async file(): Promise<void> {
    const [first = ""] = (await this.seen()).strip;
    await this.tap(await this.placeOf("strip", first, true));
    await this.play(0.5);
  }

  /** Asks who somebody in the row is, as "roy-cohn/turned". The place the game gives is their raise, and they are over it. */
  async askWho(who: string): Promise<void> {
    const raise = await this.placeOf("room", who);
    await this.ask({ ...raise, y: raise.y - 50 });
  }

  /** Plays on until something is so, and says if it never is. */
  async until(so: (seen: Seen) => boolean, seconds = 20): Promise<void> {
    for (let played = 0; !so(await this.seen()); played += 0.1) {
      if (played > seconds) {
        throw new Error(`What it waits for has not come up in ${seconds} seconds.`);
      }
      await this.play(0.1);
    }
  }

  async seen(): Promise<Seen> {
    const { unreadable, card, story, arrived, says, ...lists } = await this.page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      const {
        card: up,
        open,
        arrived: who,
        moments,
        strip,
        room: row,
        says: words,
      } = document.body.dataset;
      return {
        unreadable: localStorage.getItem("tmm2.game.unreadable") !== null,
        card: up === "dilemma",
        story: open ?? "",
        arrived: who ?? "",
        moments,
        strip,
        room: row,
        says: words ?? "",
      };
    });
    if (unreadable) {
      throw new Error("The game could not read the save, set it aside and started a new one.");
    }
    const { state } = await this.page.evaluate<{ state: GameState }>(
      `JSON.parse(localStorage.getItem("tmm2.game"))`,
    );
    return {
      state,
      card,
      story,
      arrived,
      says,
      moments: namesIn(lists.moments),
      strip: namesIn(lists.strip),
      room: namesIn(lists.room),
    };
  }

  /** What is on the screen now, in the pixels of the screen. */
  async picture(): Promise<Buffer> {
    await this.page.evaluate(() => window.stopwatch.draw());
    return this.page.screenshot();
  }

  async close(): Promise<void> {
    await this.page.close();
  }
}
