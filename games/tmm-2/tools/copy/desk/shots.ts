import { hook } from "./hook.ts";
import { eraNamed, ERAS } from "../../../src/economy/eras.ts";
import type { EraId } from "../../../src/economy/eras.ts";
import { person } from "../../../src/economy/cronies.ts";
import { lingerOf } from "../../../src/audio/linger.ts";
import { CLASSICS, headline } from "../../../src/content/news.ts";
import { momentOf } from "../../../src/mechanics/reading/moments.ts";
import { chapterOf } from "../../../src/mechanics/reading/readings.ts";
import { reading } from "../../../src/mechanics/reading/model.ts";
import { secondTerm } from "../../../src/mechanics/second-term/slot.ts";
import { FIGHTS, tributeOf } from "../../../src/mechanics/second-term/facts.ts";
import { STAY_MS } from "../../../src/mechanics/posting/card.ts";
import { posting } from "../../../src/mechanics/posting/slot.ts";
import { postCalled } from "../../../src/mechanics/posting/model.ts";
import { rows, TABS } from "../../../src/mechanics/statistics/rows.ts";
import { ACHIEVEMENTS } from "../../../src/mechanics/achievements/list.ts";
import { achievements } from "../../../src/mechanics/achievements/slot.ts";
import { CARDS, RULES } from "../../../src/mechanics/visitors/rules.ts";
import { visitors } from "../../../src/mechanics/visitors/slot.ts";
import { VISITORS } from "../../../src/mechanics/visitors/visitors.ts";
import { answer, works } from "../../../src/mechanics/works/model.ts";
import { dilemmaOf } from "../../../src/mechanics/works/dilemmas.ts";
import { thingOf } from "../../../src/mechanics/works/things.ts";
import { upgradeFor } from "../../../src/mechanics/works/upgrades.ts";
import { bought, halfway } from "../../pictures/staging.ts";
import type { Save } from "../../pictures/staging.ts";
import type { Actor } from "./actor.ts";
import { aboutIt, hasWords, pageOf, textsOf } from "./look.ts";
import type { Asked } from "./stage.ts";
import { openRow } from "./receipts.ts";
import { STATES } from "./states.ts";

const RICH = { cash: 1e40 };
const eraFor = (id: string | undefined): EraId => eraNamed(id) ?? "second-term";
/** What is about the words, and not only the same. */
const printsOf = ({ scene }: Actor, { text, others }: Asked) =>
  aboutIt(textsOf(scene), text, others);
const isUp = (actor: Actor, asked: Asked): boolean => printsOf(actor, asked).length > 0;

/** A card about something of his, as it is dealt. */
async function ask(actor: Actor, thing: string): Promise<void> {
  const served = thing.startsWith("case-");
  const card = dilemmaOf(thing);
  const era = served && card && "era" in card ? eraFor(String(card.era)) : thingOf(thing).era;
  const rate = {
    "trust-fund-kid": 200,
    casinos: 1.5e6,
    apprentice: 1.2e9,
    "first-term": 3e12,
    exile: 1.9e16,
    "second-term": 1e21,
  }[era];
  const open = { thing, rate, said: null };
  await actor.begin(
    halfway(era, {
      mechanics: {
        works: {
          open,
          ...(!served && { done: bought(thing), runs: { [thing]: thingOf(thing).seconds * 0.9 } }),
        },
      },
    }),
  );
  await actor.play(0.6);
}

/** Turns a card that is too tall until the words are in sight. */
async function turnTo(actor: Actor, text: string): Promise<void> {
  const { scene } = actor;
  for (let i = 0; i < 12; i++) {
    const card = scene["floor"].bounds;
    const at = textsOf(scene).find((each) => hasWords(each.text, text))?.rect;
    if (!card || !at || at.y + at.height < card.y + card.height - 34 || at.y < card.y + 30) {
      return;
    }
    scene["views"].firstKey("arrowdown", false);
    await actor.play(0.25);
  }
}

/** Scrolls a page of RECEIPTS until the first of the words is in sight. */
async function turnPageTo(actor: Actor, asked: Asked): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const page = pageOf();
    const seen = page?.window;
    const at = printsOf(actor, asked)[0]?.rect;
    if (!page || !seen || !at) {
      return;
    }
    const whole = at.y + at.height <= seen.y + seen.height;
    if (whole || at.y <= seen.y + 30) {
      return;
    }
    page.key("ArrowDown");
    await actor.play(0.1);
  }
}

/** Every answer comes out one way or another by luck. Here it comes out the way that is looked at. */
async function tell(actor: Actor, thing: string, which: number, outcome: number, asked: Asked) {
  await ask(actor, thing);
  const outcomes = dilemmaOf(thing)?.answers[which]?.outcomes ?? [];
  const odds = outcomes.map((each) => each.odds);
  outcomes.forEach((each, i) => (each.odds = i === outcome ? 100 : 0));
  actor.put((state) => answer(state, which) ?? state);
  outcomes.forEach((each, i) => (each.odds = odds[i] ?? 0));
  await actor.play(0.8);
  await turnTo(actor, asked.text);
}

const stays = ({ state }: Actor, id: string): number | null => {
  const moment = momentOf(state, { id, paid: 0 });
  return moment && moment.seconds * 1000;
};

/** What a game has to be like for something to happen in it. */
function placeFor(id: string): Save {
  const [kind, which = "", era] = id.split("/");
  switch (kind) {
    case "thing":
    case "golden":
      return halfway(thingOf(which).era, { mechanics: { works: { done: bought(which) } } });
    case "decision": {
      const card = dilemmaOf(which);
      const at = card && "era" in card ? eraFor(String(card.era)) : thingOf(which).era;
      const done = card && "era" in card ? {} : { done: bought(which) };
      return halfway(at, { mechanics: { works: done } });
    }
    case "hired":
      return halfway(person(which).opens, {
        working: [which],
        cronies: { [which]: { served: 5 } },
        gone: [],
      });
    case "fired":
    case "left":
    case "goodbye":
      return halfway(eraFor(era ?? person(which).opens), { working: [], cronies: {} });
    case "clipping":
      return halfway(eraFor(VISITORS.find((each) => each.id === which)?.eras[0]));
    case "post":
      return halfway(eraFor(postCalled(which)?.era));
    case "blocked":
    case "ruled":
    default:
      return halfway("second-term");
  }
}

/** Something has just happened, and is on the strip of receipts. */
async function receipt(actor: Actor, id: string): Promise<null> {
  await actor.begin(placeFor(id));
  await actor.tell(id);
  await actor.play(2);
  return null;
}

/** Something has just happened, and the screen says so. */
async function moment(actor: Actor, id: string): Promise<number | null> {
  await actor.begin(placeFor(id));
  await actor.tell(id);
  return stays(actor, id);
}

async function story(actor: Actor, id: string): Promise<null> {
  const [kind, which = ""] = id.split("/");
  await actor.begin(placeFor(id));
  if (kind === "thing" || kind === "decision") {
    actor.put((state) => reading.put(state, { book: [{ id, paid: 0 }] }));
    const { moments, input } = { moments: actor.scene["moments"], input: actor.scene.input };
    if (moments.open(which, input.activePointer)) {
      await actor.play(0.2);
      return null;
    }
  }
  if (momentOf(actor.state, { id, paid: 0 })) {
    await actor.tell(id);
    await actor.more();
    return null;
  }
  await book(actor, id);
  await openRow(actor);
  return null;
}

/** A page of RECEIPTS. */
async function book(actor: Actor, ...ids: ReadonlyArray<string>): Promise<null> {
  actor.put((state) =>
    reading.put(state, { book: ids.map((id) => ({ id, paid: 0 })), unread: [] }),
  );
  actor.scene["overlays"].show("receipts");
  await actor.play(0.3);
  const chapter = chapterOf(ids.at(-1) ?? "") ?? "bought";
  // The tab may have been given another name.
  await actor.pressWords(
    hook.edits[`code/mechanics/reading/book/NAMES/${chapter}`] ?? chapter.toUpperCase(),
  );
  await actor.play(0.1);
  return null;
}

/** Shouts what comes of pressing something that crosses the screen, whichever press and whatever luck it takes. */
async function press(actor: Actor, which: string, id: string): Promise<void> {
  const rule = RULES.get(which);
  if (!rule) {
    return;
  }
  const states = [actor.state, visitors.put(actor.state, { wall: 8 })];
  const { working } = actor.state;
  states.push({ ...actor.state, working: [] }, { ...actor.state, working: working.slice(0, 1) });
  for (const state of states) {
    for (const luck of [0.01, 0.2, 0.4, 0.6, 0.8, 0.99]) {
      for (const progress of [0.1, 0.3, 0.45, 0.6, 0.95]) {
        for (let hits = 0; hits <= 16; hits++) {
          for (let choice = 0; choice < 5; choice++) {
            const taken = (1 << hits) - 1;
            const now = visitors.put(state, { hits, taken: which === "five-words" ? taken : 0 });
            hook.said.clear();
            const pressed = rule.press({ state: now, hits, choice, progress, luck, takings });
            const came = hook.said.has(id) ? pressed : rule.miss?.({ state: now, hits, takings });
            if (came && hook.said.has(id)) {
              const { words, pay = 0, good = true } = came;
              actor.put((each) =>
                visitors.put(each, {
                  now: null,
                  told: { n: 9, id: which, words, pay, good, times: 0 },
                }),
              );
              await actor.play(0.4);
              return;
            }
          }
        }
      }
    }
  }
}

async function cross(actor: Actor, which: string): Promise<number> {
  const facts = VISITORS.find((each) => each.id === which);
  const seconds = RULES.get(which)?.seconds ?? 10;
  await actor.begin(
    halfway(eraFor(facts?.eras.at(-1)), {
      mechanics: { visitors: { now: which, left: seconds * 0.5, seed: 7 } },
    }),
  );
  await actor.play(0.3);
  return seconds * 1000;
}

let bank: Promise<ReadonlyArray<(typeof CLASSICS)[number]>> | null = null;

type Act = (
  actor: Actor,
  args: { which: string; rest: ReadonlyArray<string>; all: string },
  asked: Asked,
) => Promise<number | null | void>;

interface Acts {
  readonly [name: string]: Act;
}
const ACTS: Acts = {
  ask: (actor, { which }) => ask(actor, which),
  tell: (actor, { which, rest: [say, outcome] }, asked) =>
    tell(actor, which, Number(say), Number(outcome), asked),
  story: (actor, { all }) => story(actor, all),
  moment: (actor, { all }) => moment(actor, all),
  strip: (actor, { all }) => receipt(actor, all),
  async book(actor, { all }) {
    const [, which] = all.split("/");
    await actor.begin(placeFor(all));
    await book(actor, ...(all.startsWith("left/") ? [`hired/${which}`] : []), all);
  },

  /** Its whole page in RECEIPTS, which has the rest of the story. */
  async page(actor, { all }) {
    await actor.begin(placeFor(all));
    await book(actor, all);
    await openRow(actor);
  },

  async shop(actor, { which }) {
    const { era, kind } = thingOf(which);
    const done = bought(which, 1);
    // What ends the last era is hidden until every state is gold.
    const won = kind === "finale" && { fights: FIGHTS.map(({ state }) => state) };
    await actor.begin(
      halfway(era, { ...RICH, mechanics: { works: { done }, ...(won && { "second-term": won }) } }),
    );
    await actor.play(0.4);
    await actor.bring(which);
  },
  async more(actor, { which, rest: [steps = "1"] }) {
    const { era } = thingOf(which);
    const more = { [which]: Number(steps) };
    await actor.begin(
      halfway(era, {
        ...RICH,
        mechanics: { works: { done: [which], more, upgraded: [], shares: {} } },
      }),
    );
    await actor.play(0.6);
    await actor.bring(which);
  },
  async gold(actor, { which, rest: [part] }, asked) {
    const { era } = thingOf(which);
    const more = { [which]: (upgradeFor(which)?.needs ?? 1) + 1 };
    await actor.begin(
      halfway(era, {
        ...RICH,
        mechanics: { works: { done: [which], more, upgraded: [], shares: {} } },
      }),
    );
    await actor.play(0.6);
    await actor.bring(which);
    if (part === "tip") {
      await actor.ask(asked.id, asked.text);
    }
  },
  async map(actor, { which }) {
    await actor.begin(
      halfway(thingOf(which).era, { mechanics: { works: { done: bought(which) } } }),
    );
    const { map, tips } = { map: actor.scene["map"], tips: actor.scene["tips"] };
    const at = map.boundsOf(which);
    const spot = tips["spots"].find(({ find }) => find !== undefined);
    if (at && spot) {
      // Something else may stand in front of the middle of it.
      const parts = [0.5, 0.3, 0.7, 0.1, 0.9];
      const points = parts.flatMap((down) =>
        parts.map((across) => ({ x: at.x + at.width * across, y: at.y + at.height * down })),
      );
      points.find((point) => {
        map.find(point);
        return map.pointed?.thing.id === which;
      });
      tips.tell(spot);
      await actor.play(0.3);
    }
  },

  async buff(actor, { which }, asked) {
    await actor.begin(
      halfway("casinos", {
        effects: [
          { id: `card/taj-mahal/${which}/60`, target: "none", multiplier: 1, secondsLeft: 55 },
        ],
      }),
    );
    await actor.play(0.6);
    await actor.ask(asked.id, asked.text);
  },

  async gift(actor, { which }) {
    const { seconds } = tributeOf(which);
    await actor.begin(
      halfway("second-term", {
        mechanics: { "second-term": { ...secondTerm.initial, now: which, left: seconds * 0.55 } },
      }),
    );
    await actor.play(0.4);
    return seconds * 1000;
  },

  async visitor(actor, { which, rest: [part] }, asked) {
    const seconds = await cross(actor, which);
    if (part === "tip") {
      await actor.ask(asked.id, asked.text);
    } else if (part === "press") {
      await press(actor, which, asked.id);
      return 2000;
    } else if (part === "said") {
      for (let hits = 0; hits < CARDS.length && !isUp(actor, asked); hits++) {
        actor.scene["views"].key("e", false);
        await actor.play(0.1);
      }
    }
    return seconds;
  },

  async award(actor, { which, rest: [part] }) {
    const earned =
      part === "locked" ? {} : Object.fromEntries(ACHIEVEMENTS.map(({ id }) => [id, 1]));
    // At the start of a game nothing is earned yet, and nothing is about to be.
    await actor.begin(
      part === "locked"
        ? null
        : halfway("second-term", {
            mechanics: { achievements: { earned, fresh: [], unopened: [] } },
          }),
    );
    if (part === "locked") {
      actor.put((state) => achievements.put(state, { earned: {}, fresh: [], unopened: [] }));
    }
    actor.scene["overlays"].show("achievements");
    await actor.play(0.3);
    const i = ACHIEVEMENTS.findIndex(({ id }) => id === which);
    const at = actor.imageOf("achievements/icons", i);
    // A secret one has a question mark in place of its picture.
    const secrets = ACHIEVEMENTS.filter(({ hidden }) => hidden).findIndex(({ id }) => id === which);
    const mark = textsOf(actor.scene).filter(({ text }) => text === "?")[secrets]?.rect;
    const spot =
      at ??
      (part === "locked" && mark
        ? { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 }
        : null);
    if (spot) {
      await actor.press(spot.x, spot.y);
      await actor.play(0.1);
    }
  },

  async stats(actor, _, asked) {
    const saves = [halfway("second-term"), halfway("trust-fund-kid", { lifetimeEarned: 5000 })];
    for (const [i, save] of saves.entries()) {
      await actor.begin(save);
      if (i === 0) {
        actor.put((state) => posting.put(state, { posts: 30_000 }));
      }
      for (const tab of TABS) {
        actor.scene["overlays"].show("statistics");
        await actor.play(0.2);
        await actor.pressWords(tab);
        for (const { label } of rows(tab, actor.state)) {
          await actor.pressWords(label);
          await actor.play(0.05);
          if (isUp(actor, asked)) {
            return;
          }
        }
        actor.scene["overlays"].close();
      }
    }
  },

  async post(actor, { which }) {
    const post = postCalled(which);
    await actor.begin(halfway(eraFor(post?.era), { mechanics: { posting: { typed: 140 } } }));
    const mine = actor.state;
    // Every other one of its era has run, so that this one is next.
    const posts = (await import("../../../src/mechanics/posting/posts.json")).default;
    const seen = posts
      .filter((each) => each.era === mine.era && each !== post)
      .map(({ url }) => url);
    actor.put((state) => posting.put(state, { typed: 140, seen }));
    actor.scene["views"].key("p", false);
    await actor.play(1.2);
    return STAY_MS;
  },

  async news(actor, _, asked) {
    await actor.begin(halfway("second-term"));
    actor.scene["overlays"].show("changelog");
    await actor.play(0.2);
    for (let i = 0; i < 60 && !isUp(actor, asked); i++) {
      if (!(await turnPage(actor))) {
        return;
      }
    }
  },

  async arrives(actor, { which }) {
    const def = person(which);
    const era = def.opens;
    const thing = def.comes?.[era];
    await actor.begin(
      halfway(era, {
        cronies: {},
        gone: [],
        working: [],
        mechanics: { works: { done: thing ? bought(thing, 1) : [] } },
      }),
    );
    if (thing) {
      actor.put((state) => works.put(state, { done: [...works.of(state).done, thing] }));
    }
    for (let i = 0; i < 100 && document.body.dataset["arrived"] !== which; i++) {
      await actor.play(0.1);
    }
    await actor.play(0.4);
    return hook.stays["arrival"] ?? null;
  },
  async deed(actor, { which, rest: [i = "0"] }, asked) {
    const def = person(which);
    const each =
      (Number.isFinite(def.shelfLife) ? def.shelfLife : 300) / Math.max(1, def.deeds?.length ?? 1);
    await actor.begin(
      halfway(def.opens, {
        working: [which],
        cronies: { [which]: { served: each * (Number(i) + 0.3) } },
        gone: [],
      }),
    );
    await actor.play(0.4);
    await actor.ask(asked.id, asked.text);
  },
  async row(actor, { which }) {
    await actor.begin(
      halfway(person(which).opens, {
        working: [which],
        cronies: { [which]: { served: 5 } },
        gone: [],
      }),
    );
    await actor.play(0.4);
  },
  async shout(actor, { which }, asked) {
    const era = ERAS.find(({ id }) => id === which)?.id ?? person(which).opens;
    await actor.begin(halfway(era));
    actor.scene["banner"].show(asked.text);
    await actor.play(0.5);
    return hook.stays["banner"] ?? null;
  },

  async curtain(actor, { which }) {
    const era = eraFor(which);
    await actor.begin(halfway(era));
    actor.scene["enterEra"](true);
    await actor.play(1.5);
  },

  async ticker(actor, { all }) {
    bank ??= fetch("content/news-bank.json").then((response) => response.json());
    const item = [...(await bank), ...CLASSICS].find(({ id }) => id === all);
    const era = item && "era" in item ? eraFor(String(item.era)) : "second-term";
    await actor.begin(halfway(era));
    const ticker = actor.scene["ticker"];
    ticker.run([]);
    ticker.run([(item && headline(item)) ?? ""]);
    await actor.play(0.1);
  },
  async voice(actor, { which }, asked) {
    await actor.begin(halfway("second-term"));
    const saying = { moment: "click", clip: which };
    Object.defineProperty(actor.scene["audio"], "saying", {
      configurable: true,
      get: () => saying,
    });
    await actor.play(0.4);
    return lingerOf(asked.text);
  },

  async loading(_, __, { text }) {
    const page = document.querySelector<HTMLElement>("#loading") ?? kept;
    if (page) {
      kept = page;
      page.classList.remove("done");
      document.body.append(page);
      page.style.transition = "none";
      page.querySelector("p")!.textContent = text;
    }
  },

  async seek(actor, { which, rest }) {
    const state = STATES[which];
    if (!state) {
      throw new Error(`There is no state of the game called ${which}.`);
    }
    await state(actor, rest);
  },
};
let kept: HTMLElement | null = null;
const takings = (seconds: number): number => seconds * 100;

/** Presses the arrow to the next page. False on the last. */
async function turnPage(actor: Actor): Promise<boolean> {
  const count = textsOf(actor.scene).find(({ text }) => /^\d+ ?\/ ?\d+$/.test(text.trim()));
  const [now = 0, last = 0] = (count?.text ?? "").split("/").map(Number);
  if (!count || now >= last) {
    return false;
  }
  await actor.press(count.rect.x + count.rect.width + 12, count.rect.y + count.rect.height / 2);
  return true;
}

/** Brings the game to a moment. Says how long that would stay up, in milliseconds, or null if it stays until something is pressed. */
export async function act(actor: Actor, asked: Asked): Promise<number | null> {
  const [name = "", ...args] = asked.shot.split("/");
  const { audio } = { audio: actor.scene["audio"] };
  Reflect.deleteProperty(audio, "saying");
  // stopwatch.ts has a Date of its own, so without this one the real hours are back.
  Reflect.deleteProperty(Date.prototype, "getHours");
  if (name !== "loading") {
    kept ??= document.querySelector<HTMLElement>("#loading");
    kept?.remove();
  }
  document.querySelectorAll("dialog").forEach((each) => each.remove());
  const [which = "", ...rest] = args;
  const found = ACTS[name];
  if (!found) {
    throw new Error(`There is no way to show ${asked.shot}.`);
  }
  const stays = await found(actor, { which, rest, all: args.join("/") }, asked);
  if (name !== "loading" && !isUp(actor, asked)) {
    await actor.ask(asked.id, asked.text);
  }
  await turnPageTo(actor, asked);
  return stays ?? null;
}
