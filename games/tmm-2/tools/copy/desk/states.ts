import { DOZE } from "../../../src/economy/economy.ts";
import type { Crony } from "../../../src/economy/economy.ts";
import type { EraId } from "../../../src/economy/eras.ts";
import { ERAS } from "../../../src/economy/eras.ts";
import { openSaveBox } from "../../../src/ui/save-box.ts";
import { chapterOf } from "../../../src/mechanics/reading/readings.ts";
import { reading } from "../../../src/mechanics/reading/model.ts";
import { posting } from "../../../src/mechanics/posting/slot.ts";
import { secondTerm } from "../../../src/mechanics/second-term/slot.ts";
import { asPlaytest } from "../../../src/playtest/playtest.ts";
import { bought, halfway } from "../../pictures/staging.ts";
import type { Save } from "../../pictures/staging.ts";
import type { Actor } from "./actor.ts";
import { openRow } from "./receipts.ts";

type State = (actor: Actor, args: ReadonlyArray<string>) => Promise<void>;

const RICH = 1e40;
const era = (id: string | undefined): EraId =>
  ERAS.find((each) => each.id === id)?.id ?? "second-term";
const from =
  (save: Save | null, seconds = 1.5): State =>
  async (actor) => {
    await actor.begin(save);
    await actor.play(seconds);
  };
const works = (id: EraId, slice: NonNullable<Save["mechanics"]>[string], more: Save = {}): Save =>
  halfway(id, { ...more, mechanics: { works: slice } });
const page =
  (
    id: Parameters<Actor["scene"]["overlays"]["show"]>[0],
    save: Save = halfway("second-term"),
  ): State =>
  async (actor) => {
    await actor.begin(save);
    actor.scene["overlays"].show(id);
    await actor.play(0.3);
  };
const chair = (
  who: string,
  id: EraId,
  crony: { served: number } & Partial<Crony>,
  more: Save = {},
): Save => halfway(id, { working: [who], cronies: { [who]: crony }, gone: [], ...more });

/** Buys whatever brings somebody to him, so that they are around. */
async function turnUp(actor: Actor, who: string): Promise<void> {
  const { person } = await import("../../../src/economy/cronies.ts");
  const { works: slot } = await import("../../../src/mechanics/works/model.ts");
  actor.put((state) => {
    const thing = person(who).comes?.[state.era];
    const { done } = slot.of(state);
    return thing === undefined || done.includes(thing)
      ? state
      : slot.put(state, { done: [...done, thing] });
  });
}

/** Begins again with everybody at home for now who would be asked before somebody, so that the first chair is theirs. A chair keeps whoever it has had from the start. */
async function makeWay(actor: Actor, who: string): Promise<void> {
  const { candidates } = await import("../../../src/economy/economy.ts");
  const { state } = actor;
  const ids = candidates(state).map(({ id }) => id);
  const home = { served: 5, earned: 5000, raises: 0, away: 600 };
  const before = ids.slice(0, ids.indexOf(who)).map((id) => [id, home] as const);
  await actor.begin({
    ...state,
    cronies: { ...state.cronies, ...Object.fromEntries(before) },
  });
  const [first] = actor.scene["lineup"]["seats"];
  if (first?.id !== who) {
    throw new Error(`The first chair is for ${first?.id ?? "nobody"}, not ${who}.`);
  }
}

const LOST_2020 = [
  "Illinois",
  "Minnesota",
  "Washington",
  "Oregon",
  "Colorado",
  "California",
  "New York",
];

/** Presses the first of some states that nothing of his is standing on. */
async function pressState(actor: Actor, names: ReadonlyArray<string>): Promise<void> {
  const { map } = { map: actor.scene["map"] };
  for (const name of names) {
    const sheet = `${name} sheet`;
    const { x, y } = map.locate(map["sheet"].cuts[sheet] ? sheet : name);
    for (const [dx, dy] of [
      [0, 0],
      [8, 0],
      [-8, 0],
      [0, 8],
      [0, -8],
      [12, 10],
      [-12, -10],
    ] as const) {
      const at = { x: x + dx, y: y + dy };
      if (map.thingAt(at, 0) === null && map.stateAt(at, 0) === name) {
        await actor.press(at.x, at.y);
        return;
      }
    }
  }
}

/** Whether the browser lets anything be copied, which goes both ways. */
let copies = false;

interface Saves {
  readonly [name: string]: Save;
}

/** Moments of the game that things made up in the code are looked for in, by name. What comes after the name says which of several. */
interface States {
  readonly [name: string]: State;
}
export const STATES: States = {
  async welcome(actor) {
    await actor.begin(null, "stays");
    await actor.play(1.5);
  },
  async back(actor, [how]) {
    await actor.begin(halfway("casinos", how === "asleep" ? { idle: 1000 } : {}), "stays");
    await actor.play(1);
  },
  at: async (actor, [id, cash]) => {
    await actor.begin(halfway(era(id), cash === undefined ? {} : { cash: Number(cash) }));
    await actor.play(1.5);
  },
  async first(actor, [clicks = "0"]) {
    await actor.begin(null);
    for (let i = 0; i < Number(clicks); i++) {
      actor.scene["withdraw"](300, 200);
      await actor.play(0.1);
    }
    await actor.play(clicks === "1" ? 0.3 : 2);
  },
  /** What a new player is shown next, step by step. */
  async lesson(actor, [step]) {
    const kid = { era: "trust-fund-kid" as const, lifetimeEarned: 5000, clicks: 50 };
    const bare = {
      ...halfway("trust-fund-kid"),
      ...kid,
      cronies: {},
      working: [],
      gone: [],
    };
    const done = (ids: ReadonlyArray<string>, more: Readonly<Record<string, number>> = {}) => ({
      ...bare.mechanics,
      works: { done: ids, more, quiet: 1e6 },
    });
    const [lot = ""] = bought("bonwit-teller");
    const saves: Saves = {
      build: { ...bare, cash: 1e6, mechanics: done([]) },
      father: { ...bare, cash: 1e6, mechanics: done([lot]) },
      raise: {
        ...bare,
        cash: 1e6,
        mechanics: done([lot], { [lot]: 1 }),
        working: ["fred-trump"],
        cronies: { "fred-trump": { served: 5 } },
      },
      up: {
        ...bare,
        cash: RICH,
        mechanics: {
          ...bare.mechanics,
          works: { done: bought("trust-fund-kid", 1), more: { [lot]: 1 }, quiet: 1e6 },
        },
        gone: [{ id: "fred-trump", how: "fired" }],
        cronies: { "fred-trump": { served: 1 } },
      },
      post: halfway("apprentice", { mechanics: { posting: { typed: 140, posts: 0 } } }),
    };
    await actor.begin(saves[step ?? "build"] ?? bare);
    await actor.play(step === "up" ? 6 : 4);
  },
  dither: from(halfway("casinos", { cash: RICH }), 11),
  async asleep(actor) {
    await actor.begin(halfway("second-term", { idle: DOZE.after - 5 }));
    await actor.play(12);
  },
  red: from(halfway("casinos", { cash: -4e8 })),
  /** Somebody at work, or the empty place that they might take. */
  async crew(actor, [who = "roy-cohn", how = "loyal", id]) {
    const { person } = await import("../../../src/economy/cronies.ts");
    const def = person(who);
    const { shelfLife } = def;
    const when = era(id ?? def.opens);
    const served = how === "turned" ? shelfLife + 2 : how === "old" ? shelfLife * 0.8 : 5;
    const crony = {
      served,
      earned: 5000,
      raises:
        how === "raised"
          ? 5
          : how === "raised-once"
            ? 1
            : how === "raised-twice" || how === "kept"
              ? 2
              : 0,
      ...(how === "unpaid" && { unpaid: 30 }),
      ...(how === "promoted" && { transition: { left: 8, perSecond: 100 } }),
    };
    const save =
      how === "away" || how === "new" || how === "rehire" || how === "kept"
        ? chair(
            who,
            when,
            { served: 0 },
            {
              working: [],
              cronies: how === "new" ? {} : { [who]: { ...crony, away: how === "away" ? 40 : 0 } },
              cash: RICH,
            },
          )
        : chair(who, when, crony, { cash: RICH });
    await actor.begin(save);
    await turnUp(actor, who);
    if (how === "new") {
      await makeWay(actor, who);
    }
    await actor.play(1.2);
  },
  /** Every chair is taken. */
  async full(actor) {
    await actor.begin(
      halfway("casinos", {
        cronies: {
          "ivana-trump": { served: 5 },
          "allen-weisselberg": { served: 5 },
          "barbara-res": { served: 5 },
        },
        working: ["ivana-trump", "allen-weisselberg", "barbara-res"],
      }),
    );
    await actor.play(1);
  },
  /** Something somebody in the row does, or that is done to them. */
  async does(actor, [what = "hire", who = "roy-cohn"]) {
    const { person, sweatFor } = await import("../../../src/economy/cronies.ts");
    const def = person(who);
    const { shelfLife } = def;
    const out = {
      working: [],
      cronies: what === "rehire" ? { [who]: { served: 9 } } : {},
      cash: RICH,
    };
    const served = what === "goes" ? shelfLife + sweatFor(def) - 0.1 : 5;
    await actor.begin(
      chair(who, def.opens, { served }, what.includes("hire") ? out : { cash: RICH }),
    );
    await actor.play(0.3);
    const { scene } = actor;
    const { hire, raise, fire } = {
      hire: scene["hire"],
      raise: scene["raise"],
      fire: scene["fire"],
    };
    const deeds = new Map([
      ["hire", hire],
      ["rehire", hire],
      ["raise", raise],
      ["fire", fire],
    ]);
    deeds.get(what)?.call(scene, who);
    await actor.play(what === "goes" ? 0.8 : 0.4);
  },
  /** A press on somebody that does nothing. */
  async refused(actor, [why, who = "roy-cohn"]) {
    const { person } = await import("../../../src/economy/cronies.ts");
    const def = person(who);
    if (why === "full") {
      await STATES["full"]?.(actor, []);
      actor.scene["lineup"].press("john-barron");
    } else {
      const crony = {
        served: 5,
        raises: why === "raised" ? 5 : 0,
        ...(why === "unpaid" && { unpaid: 30 }),
        ...(why === "away" && { away: 40 }),
      };
      await actor.begin(
        chair(who, def.opens, crony, { cash: RICH, ...(why === "away" && { working: [] }) }),
      );
      await turnUp(actor, who);
      await actor.play(0.5);
      const lineup = actor.scene["lineup"];
      if (why === "shrug" || why === "unpaid-shrug") {
        const seat = lineup["seats"].find((each) => each.id === who);
        if (seat) {
          lineup["shrug"](seat, who);
        }
      } else {
        lineup.press(why === "nobody" ? "elon-musk" : who);
      }
    }
    await actor.play(0.2);
  },

  "shop-tip": async (actor, [which = "casinos", kind = "building"]) => {
    const { thingsOf } = await import("../../../src/mechanics/works/things.ts");
    const at = era(which);
    const things = thingsOf(at);
    const i = things.findLastIndex((each) => each.kind === kind);
    const next = things[i];
    await actor.begin(works(at, { done: next ? bought(next.id, 1) : [] }, { cash: RICH }));
    await actor.play(0.5);
    if (next) {
      await actor.bring(next.id);
    }
  },
  /** What he has, with so much more put into it. */
  async owned(actor, [which = "commodore", steps = "2", gold]) {
    const { thingOf } = await import("../../../src/mechanics/works/things.ts");
    const more = { [which]: Number(steps) };
    await actor.begin(
      works(
        thingOf(which).era,
        { done: [which], more, upgraded: gold ? [which] : [] },
        { cash: RICH },
      ),
    );
    await actor.play(0.6);
  },
  async sold(actor, [which = "", left]) {
    const { thingOf } = await import("../../../src/mechanics/works/things.ts");
    const runs = left ? { [which]: Number(left) } : {};
    await actor.begin(works(thingOf(which).era, { done: bought(which), runs }));
    await actor.play(0.3);
    const { map, tips } = { map: actor.scene["map"], tips: actor.scene["tips"] };
    const at = map.boundsOf(which);
    const spot = tips["spots"].find(({ find }) => find !== undefined);
    if (at && spot) {
      map.find({ x: at.x + at.width / 2, y: at.y + at.height / 2 });
      tips.tell(spot);
      await actor.play(0.3);
    }
  },
  mystery: async (actor, [id = "casinos", less = "2"]) => {
    await actor.begin(works(era(id), { done: bought(era(id), Number(less)) }, { cash: RICH }));
    await actor.play(0.5);
    await actor.bring(bought(era(id)).at(-1)!);
  },
  empty: from(works("casinos", { done: bought("casinos") }, { cash: RICH }), 0.5),
  buffs: from(
    halfway("casinos", {
      effects: ["refunds", "credit", "oath", "backlash", "news", "donors"].map((id, i) => ({
        id: `card/taj-mahal/${id}/60`,
        target: "none",
        multiplier: 1,
        secondsLeft: 55 - i * 8,
      })),
    }),
    0.5,
  ),
  async frenzy(actor, [left = "10"]) {
    await actor.begin(halfway("second-term", { mechanics: { posting: { typed: 140 } } }));
    actor.scene["views"].key("p", false);
    await actor.play(1.2);
    if (left === "0") {
      await actor.play(11.6);
    }
  },
  async phone(actor, [id = "second-term", typed = "20", more]) {
    await actor.begin(halfway(era(id), { mechanics: { posting: { typed: Number(typed) } } }));
    if (more === "banned") {
      await actor.begin(
        halfway("exile", { mechanics: { posting: { typed: 0 }, works: { done: [] } } }),
      );
    }
    // By then no bill is in front of it.
    await actor.play(1.5);
  },
  /** A decision, asked or answered, whatever it is about. */
  async card(
    actor,
    [which = "taj-mahal", id = "casinos", answer, outcome = "0", cash = "0", gain = "0"],
  ) {
    const said =
      answer === undefined
        ? null
        : {
            answer: Number(answer),
            outcome: Number(outcome),
            cash: Number(cash),
            gain: Number(gain),
          };
    await actor.begin(
      works(
        era(id),
        {
          done: which.startsWith("case-") ? [] : bought(which),
          open: { thing: which, rate: 1e6, said },
        },
        Number(cash) < 0 ? { cash: -1e9 } : {},
      ),
    );
    await actor.play(0.8);
  },
  async count(actor, [how]) {
    const peeled = how === "over" ? { Arizona: 4, Georgia: 4 } : { Arizona: 4 };
    await actor.begin(
      works("first-term", {
        done: bought("first-term"),
        count: { rate: 10, seconds: 9, peeled, held: {}, after: 0 },
      }),
    );
    await actor.play(1);
  },
  async sign(actor, [id = "second-term", fights = "2"]) {
    const { FIGHTS } = await import("../../../src/mechanics/second-term/facts.ts");
    await actor.begin(
      halfway(era(id), {
        mechanics: {
          "second-term": { fights: FIGHTS.slice(0, Number(fights)).map(({ state }) => state) },
        },
      }),
    );
    await actor.play(0.5);
  },
  async end(actor, [how]) {
    const best = {
      won: 3000,
      best: how === "best" ? 3000 : 2900,
      ...(how === "older" && { pace: 0 }),
    };
    await actor.begin(works("second-term", { done: bought("second-term"), ...best }));
    if (how === "playtest") {
      actor.put(asPlaytest);
    }
    await actor.play(4);
  },
  async map(actor, [what]) {
    if (what === "fight") {
      await actor.begin(
        halfway("second-term", {
          cash: RICH,
          mechanics: { "second-term": { fights: [] }, reading: { seen: [] } },
        }),
      );
      actor.scene["mapPlay"]["pickFight"]();
    } else {
      await actor.begin(
        what !== "slide"
          ? works(
              "first-term",
              {
                done: bought("first-term"),
                count: {
                  rate: 10,
                  seconds: 4,
                  peeled: {},
                  held: what === "stay" ? { Arizona: 9 } : {},
                  after: 0,
                },
              },
              what === "broke" ? { cash: -1e20 } : { cash: RICH },
            )
          : works("first-term", { done: bought("first-term") }, { cash: RICH }),
      );
      await actor.play(0.3);
      await pressState(actor, what === "slide" ? LOST_2020 : ["Arizona"]);
    }
    await actor.play(0.2);
  },

  settings: page("settings"),
  again: page("again"),
  keys: page("keys"),
  async statistics(actor, [tab = "MONEY", row = "0", how]) {
    await actor.begin(
      how === "poor" ? halfway("trust-fund-kid", { lifetimeEarned: 5000 }) : halfway("second-term"),
    );
    if (how === "posts") {
      actor.put((state) => posting.put(state, { posts: 30_000 }));
    }
    const { TABS, rows } = await import("../../../src/mechanics/statistics/rows.ts");
    actor.scene["overlays"].show("statistics");
    await actor.play(0.2);
    await actor.pressWords(tab);
    const chosen = TABS.find((each) => each === tab) ?? "MONEY";
    await actor.pressWords(rows(chosen, actor.state)[Number(row)]?.label ?? "");
    await actor.play(0.1);
  },
  /** Somebody who has been with him before. */
  async "arrives-back"(actor) {
    const { person, PEOPLE } = await import("../../../src/economy/cronies.ts");
    const { eraIndex } = await import("../../../src/economy/eras.ts");
    const who = PEOPLE.find(({ opens, comes }) =>
      Object.keys(comes ?? {}).some((each) => eraIndex(era(each)) > eraIndex(opens)),
    );
    const at = ERAS.findLast(({ id }) => who?.comes?.[id])?.id ?? "casinos";
    const thing = person(who?.id ?? "").comes?.[at] ?? "";
    await actor.begin(
      halfway(at, { working: [], gone: [], mechanics: { works: { done: bought(thing, 1) } } }),
    );
    const { works: slot } = await import("../../../src/mechanics/works/model.ts");
    actor.put((state) => slot.put(state, { done: [...slot.of(state).done, thing] }));
    await actor.play(2);
  },
  achievements: page("achievements"),
  changelog: page("changelog"),
  petition: page("petition"),
  async receipts(actor, ids) {
    const id = ids.join("/");
    const [, who = "roy-cohn"] = ids;
    await actor.begin(halfway("second-term"));
    const items = id.includes("/")
      ? [...(chapterOf(id) === "cronies" ? [`hired/${who}`] : []), id]
      : [];
    actor.put((state) =>
      reading.put(state, {
        book: items.map((each) => ({ id: each, paid: ids[0] === "decision" ? 5e6 : 50 })),
        unread: [],
      }),
    );
    actor.scene["overlays"].show("receipts");
    await actor.play(0.3);
    const chapter = id.includes("/") ? chapterOf(id) : id;
    await actor.pressWords((chapter ?? "bought").toUpperCase());
    await actor.play(0.1);
  },
  /** The whole page about one line of RECEIPTS. */
  async receipt(actor, ids) {
    await STATES["receipts"]?.(actor, ids);
    await openRow(actor);
  },
  async moment(actor, ids) {
    await actor.begin(halfway("second-term", { gone: [] }));
    await actor.tell(ids.join("/"), ids[0] === "blocked" ? 5e5 : 0);
  },
  /** On the strip of receipts. */
  async strip(actor, ids) {
    await actor.begin(halfway("second-term"));
    await actor.tell(ids.join("/"));
    await actor.play(2);
  },
  async goodbyes(actor) {
    await actor.begin(halfway("second-term"));
    actor.put((state) =>
      reading.put(state, {
        news: ["roy-cohn", "ivana-trump"].map((who, i) => ({
          id: `goodbye/${who}/casinos`,
          paid: 0,
          n: i + 1,
        })),
        told: 2,
      }),
    );
    await actor.play(0.4);
  },
  async taken(actor, [which = "gold-bar"]) {
    const { tributeOf } = await import("../../../src/mechanics/second-term/facts.ts");
    await actor.begin(
      halfway("second-term", {
        mechanics: {
          "second-term": {
            ...secondTerm.initial,
            now: which,
            left: tributeOf(which).seconds * 0.5,
          },
          reading: { seen: [] },
        },
      }),
    );
    await actor.play(0.3);
    actor.scene["views"].key("e", false);
    await actor.play(0.4);
  },
  /** What is running because of what crossed the screen. */
  async notes(actor, [what]) {
    const slices: Saves = {
      wall: { mechanics: { visitors: { wall: 3 } } },
      pen: { mechanics: { visitors: { pen: 8 } } },
      debt: { mechanics: { visitors: { debt: 5e6, due: 15 } } },
      leaked: { mechanics: { visitors: { leaked: true } } },
      windmill: { mechanics: { visitors: { now: "windmill", left: 8 } } },
      all: {
        effects: [{ id: "visitors-hannibal", target: "all", multiplier: 3, secondsLeft: 20 }],
      },
      click: {
        effects: [
          { id: "visitors-short-fingers", target: "click", multiplier: 4, secondsLeft: 12 },
        ],
      },
      property: {
        effects: [
          { id: "visitors-home-alone", target: "property", multiplier: 3, secondsLeft: 20 },
        ],
      },
    };
    await actor.begin(halfway("casinos", slices[what ?? "wall"]));
    await actor.play(0.4);
  },
  async unsaved(actor) {
    await actor.begin(halfway("casinos"));
    actor.scene["warned"] = false;
    actor.scene["session"].unsaved = true;
    await actor.play(0.6);
  },
  async tab(actor) {
    await actor.begin(halfway("casinos"));
    actor.scene["aside"] = false;
    actor.scene["session"].displaced = true;
    await actor.play(0.8);
    actor.scene["session"].displaced = false;
    actor.scene["aside"] = false;
  },
  async save(_, [press]) {
    openSaveBox("What stands for a game, in letters and digits", () => false);
    if (press === "copy" && !copies) {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("no")) },
      });
    }
    if (press) {
      document.querySelector<HTMLButtonElement>(`[data-do=${press}]`)?.click();
      await window.stopwatch.run(50);
    }
  },
  async eras(actor, [how]) {
    await actor.begin(halfway("casinos"));
    const { session } = { session: actor.scene["session"] };
    if (how === "own") {
      session.tryOut(actor.state);
    }
    actor.scene["switchEras"]?.();
  },
  async posted(actor) {
    await actor.begin(halfway("apprentice", { mechanics: { posting: { typed: 140 } } }));
    actor.put((state) => posting.put(state, { typed: 140 }));
    actor.scene["views"].key("p", false);
    await actor.play(1.2);
  },
  /** The count, a moment before something becomes of a state. */
  async peeling(actor, [what]) {
    const count = {
      rate: what === "broke" ? 1e30 : 10,
      seconds: what === "starts" ? 2.9 : 8,
      peeled: what === "gone" ? { Arizona: 8.9 } : {},
      held: {},
      after: 0,
    };
    await actor.begin(works("first-term", { done: bought("first-term"), count }, { cash: RICH }));
    if (what === "slips" || what === "broke") {
      const { works: slot } = await import("../../../src/mechanics/works/model.ts");
      await pressState(actor, ["Arizona"]);
      const pointer = actor.scene.input.mousePointer;
      pointer.isDown = true;
      actor.scene["mapPlay"]["hand"] = pointer;
      actor.put((state) => {
        const now = slot.of(state).count;
        const held = { Arizona: what === "slips" ? 3.95 : 0.5 };
        const next = now && slot.put(state, { count: { ...now, holding: "Arizona", held } });
        return next ? { ...next, ...(what === "broke" && { cash: 0 }) } : state;
      });
    }
    await actor.play(0.4);
    actor.scene.input.mousePointer.isDown = false;
  },
  /** Only one person is left to come. */
  async "one-waits"(actor) {
    await actor.begin(chair("fred-trump", "trust-fund-kid", { served: 5 }));
    await actor.play(0.5);
  },
  /** Nobody around but people who will not come back yet. */
  async "all-away"(actor, [id = "trust-fund-kid"]) {
    const { candidates } = await import("../../../src/economy/economy.ts");
    await actor.begin(halfway(era(id), { working: [], cash: RICH }));
    actor.put((state) => ({
      ...state,
      cronies: Object.fromEntries(
        candidates(state).map(({ id }) => [id, { served: 0, earned: 5, raises: 0, away: 40 }]),
      ) as typeof state.cronies,
    }));
    await actor.play(0.6);
  },
  /** After midnight, with something typed that he really sent at night. */
  async night(actor, [how]) {
    Date.prototype.getHours = () => 1;
    await actor.begin(halfway("first-term", { mechanics: { posting: { typed: 140 } } }));
    await actor.play(0.4);
    if (how === "sent") {
      actor.scene["views"].key("p", false);
      await actor.play(1.2);
    }
  },
  async crossing(actor, [which = "hamberders", share = "0.9"]) {
    const { RULES } = await import("../../../src/mechanics/visitors/rules.ts");
    const { VISITORS } = await import("../../../src/mechanics/visitors/visitors.ts");
    const seconds = RULES.get(which)?.seconds ?? 10;
    const at = era(VISITORS.find((each) => each.id === which)?.eras.at(-1));
    await actor.begin(
      halfway(at, {
        mechanics: { visitors: { now: which, left: seconds * (1 - Number(share)), seed: 7 } },
      }),
    );
    await actor.play(0.1);
  },
  /** He presses the shop while a card waits for him. */
  async veil(actor) {
    await STATES["card"]?.(actor, []);
    // On a phone the foot of the shop is under the card, and still in reach.
    const { x, y, height } = actor.scene["shop"]["area"];
    await actor.press(x + 15, y + height - 14);
    await actor.play(0.1);
  },
  /** One of the tabs of the shop, by its name. */
  async shelf(actor, [id = "casinos", name = "SHOWBIZ"]) {
    await actor.begin(halfway(era(id)));
    await actor.play(0.4);
    await actor.pressWords(name);
    await actor.play(0.3);
  },
  /** He has lost a case, and has put the card away. */
  async infamous(actor) {
    const answers = [{ thing: "case-mug-shot", answer: 1, outcome: 0 }];
    await actor.begin(works("exile", { answers }));
    await actor.play(0.5);
  },
  /** Everything is bought but what ends the era. */
  async nearly(actor, [id = "second-term", what]) {
    const { FIGHTS } = await import("../../../src/mechanics/second-term/facts.ts");
    const { DILEMMAS } = await import("../../../src/mechanics/works/dilemmas.ts");
    const at = era(id);
    const fights = FIGHTS.slice(0, what === "one" ? -1 : undefined).map(({ state }) => state);
    await actor.begin(
      halfway(at, {
        cash: RICH,
        mechanics: {
          works: {
            done: bought(at, 1),
            waiting: [],
            open: null,
            met: DILEMMAS.map(({ thing }) => thing),
          },
          "second-term": { fights },
        },
      }),
    );
    await actor.play(0.5);
    await actor.bring(bought(at).at(-1)!);
  },
  /** A judge has stopped something of his. */
  async judged(actor) {
    await actor.begin(
      halfway("second-term", {
        effects: [{ id: "card/ballroom/judge/20", target: "none", multiplier: 1, secondsLeft: 15 }],
        mechanics: { works: { done: bought("second-term", 1) } },
      }),
    );
    await actor.play(0.5);
  },
  /** Prices have changed, and there is nothing left to buy. */
  async "nothing-left"(actor) {
    await actor.begin(
      works(
        "casinos",
        { done: bought("casinos") },
        {
          effects: [
            { id: "card/taj-mahal/credit/60", target: "none", multiplier: 1, secondsLeft: 50 },
          ],
        },
      ),
    );
    await actor.play(0.5);
  },
  /** What an answer of his left running. */
  async left(actor) {
    const answers = [{ thing: "taj-mahal", answer: 1, outcome: 0 }];
    await actor.begin(
      works(
        "casinos",
        { answers },
        {
          effects: [
            { id: "card/taj-mahal/credit/45", target: "none", multiplier: 1, secondsLeft: 40 },
          ],
        },
      ),
    );
    await actor.play(0.5);
  },
  /** He puts more into something, and the map says what it has come to. */
  async grew(actor, [which = "commodore", steps]) {
    const { putIn } = await import("../../../src/mechanics/works/model.ts");
    const { thingOf } = await import("../../../src/mechanics/works/things.ts");
    const thing = thingOf(which);
    await actor.begin(
      works(
        thing.era,
        { done: [which], more: { [which]: Number(steps ?? thing.steps?.length ?? 1) } },
        { cash: RICH },
      ),
    );
    actor.put((state) => putIn(state, thing) ?? state);
    await actor.play(0.4);
  },
  /** Two things pay out at once. */
  async "paid-out"(actor) {
    const { thingsOf } = await import("../../../src/mechanics/works/things.ts");
    const two = thingsOf("casinos")
      .filter(({ kind }) => kind === "stunt")
      .slice(0, 2);
    await actor.begin(
      works("casinos", {
        done: bought("casinos"),
        runs: Object.fromEntries(two.map(({ id }) => [id, 0.05])),
      }),
    );
    await actor.play(0.3);
  },
  /** Asked about on the map, once it pays him nothing. */
  async stopped(actor, [which = "trump-shuttle", how]) {
    const { thingOf } = await import("../../../src/mechanics/works/things.ts");
    await actor.begin(
      works(thingOf(which).era, {
        done: bought(thingOf(which).era),
        ...(how === "noon" ? { left: true } : { shares: { [which]: 0 } }),
      }),
    );
    await actor.play(0.3);
    const { map, tips } = { map: actor.scene["map"], tips: actor.scene["tips"] };
    const at = map.boundsOf(which);
    const spot = tips["spots"].find(({ find }) => find !== undefined);
    if (at && spot) {
      map.find({ x: at.x + at.width / 2, y: at.y + at.height / 2 });
      tips.tell(spot);
      await actor.play(0.3);
    }
  },
  /** Asks what he makes a second while the game waits. */
  async waits(actor) {
    await actor.begin(
      works(
        "casinos",
        { done: bought("taj-mahal"), open: { thing: "taj-mahal", rate: 1e6, said: null } },
        { idle: 1000 },
      ),
    );
    await actor.play(1);
  },
  /** The settings, with everything the other way about. */
  async flipped(actor) {
    await STATES["settings"]?.(actor, []);
    await actor.pressWords("ON");
    await actor.play(0.1);
  },
  /** Another era to try, pressed. */
  async "eras-pressed"(actor, [how]) {
    await STATES["eras"]?.(actor, ["here"]);
    const { session } = { session: actor.scene["session"] };
    session.tryOut = () => false;
    document.querySelector<HTMLButtonElement>("[data-era=casinos]")?.click();
    if (how === "refused") {
      await actor.play(0.3);
    }
    Reflect.deleteProperty(session, "tryOut");
  },
  async copied(actor) {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => {} },
    });
    copies = true;
    await STATES["save"]?.(actor, ["copy"]);
    copies = false;
    await window.stopwatch.run(50);
  },
  /** He has bought it all, and still has a card to answer before the last thing shows itself. */
  async undecided(actor) {
    const last = bought("casinos").at(-1)!;
    await actor.begin(
      works("casinos", {
        done: bought("casinos", 1),
        waiting: ["taj-mahal"],
        open: null,
        quiet: 1e6,
      }),
    );
    await actor.play(4);
    await actor.bring(last);
  },
  /** He has bought everything there is on a tab. */
  async "bought-out"(actor, [id = "second-term", name = "STUNTS"]) {
    await actor.begin(works(era(id), { done: bought(era(id), 1) }));
    // The money that falls at first is in the way.
    await actor.play(4);
    await actor.pressWords(name);
    await actor.play(0.3);
  },
  /** He can put more into something, and has thought about it for a while. */
  async "or-more"(actor, [id = "trust-fund-kid", less = "2"]) {
    await actor.begin(
      works(
        era(id),
        { done: bought(era(id), Number(less)), more: {}, best: null, quiet: 1e6 },
        {
          cash: RICH,
          clicks: 50,
          working: ["fred-trump"],
          cronies: { "fred-trump": { served: 5, raises: 1 } },
        },
      ),
    );
    await actor.play(11);
  },
};
