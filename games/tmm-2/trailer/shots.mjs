/**
 * What is filmed. Each take is the real game, opened on a staged save and played by a script.
 *
 * - `save` is the game it opens on, from saves.mjs. Without one, it opens like the first time.
 * - `voice` says which of the game's recordings he uses at a moment. A moment not listed passes in silence,
 *   as many do in the game.
 * - `seed` is its luck, where the one it would get puts the wrong quote on the ticker.
 * - `before` runs off camera, `lead` seconds pass, then `script` runs at these times in seconds.
 *   Both get the game's scene and the rig in page.js, and run in the page, so they can use nothing
 *   from this file.
 */
import { readFileSync } from "node:fs";
import { reach } from "./saves.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8"));
const DEALS = read("mechanics/golden-age/deals.json").map(({ id }) => id);
const STATES = read("content/us-map.json").states;

/** Everything he posted in an era before this one, so that it is the next. */
function upTo(text) {
  const posts = read("mechanics/posting/posts.json");
  const { era } = posts.find((post) => post.text === text);
  const mine = posts.filter((post) => post.era === era);
  return mine
    .slice(
      0,
      mine.findIndex((post) => post.text === text),
    )
    .map(({ url }) => url);
}

/** Somebody clicking him this many times a second, for a while. */
const clicking = (from, to, each = 0.13) =>
  Array.from({ length: Math.floor((to - from) / each) }, (_, i) => [
    from + i * each,
    (scene, rig) => {
      const { x, y } = scene.trump.handPoint;
      rig.click(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 16);
    },
  ]);

const STAFF = {
  "first-term": {
    seats: ["the-children", "mike-pence", null, "rudy-giuliani"],
    cabinet: {
      "the-children": { level: 4 },
      "mike-pence": { level: 2, served: 20 },
      "rudy-giuliani": { level: 2, served: 20 },
    },
  },
  exile: {
    seats: ["the-children", "allen-weisselberg", "mike-lindell", "sidney-powell"],
    cabinet: {
      "the-children": { level: 6 },
      "allen-weisselberg": { level: 6, served: 20 },
      "mike-lindell": { level: 2, served: 10 },
      "sidney-powell": { level: 2, served: 10 },
    },
  },
  "second-term": {
    seats: ["elon-musk", "pete-hegseth", "the-children", "kristi-noem"],
    cabinet: {
      "elon-musk": { level: 3, served: 20 },
      "pete-hegseth": { level: 2, served: 20 },
      "the-children": { level: 8 },
      "kristi-noem": { level: 2, served: 20 },
    },
  },
  "golden-age": {
    seats: ["jd-vance", "pete-hegseth", "the-children", "mike-lindell"],
    cabinet: {
      "jd-vance": { level: 3 },
      "pete-hegseth": { level: 3 },
      "the-children": { level: 9 },
      "mike-lindell": { level: 3 },
    },
  },
};
/** The hints that greet a new era have been read. */
const READ = { heat: { news: 900, landed: 1, heat: 22 }, grift: { collapses: 1 } };

const won = {
  cash: 6e28,
  lifetimeEarned: 7.8e29,
  gilded: STATES,
  seconds: 2701,
  mintTier: 11,
  ...STAFF["golden-age"],
  mechanics: { ...READ, "golden-age": { named: DEALS, won: 2701, seen: false } },
};
/** Presses on until the ending has got to this page. */
const turnTo = (page) => `async (scene, rig) => {
  await rig.skip(190);
  for (let i = 0; i < ${page}; i++) {
    await rig.skip(60);
    rig.key(" ");
  }
}`;

export const SHOTS = {
  letter: {
    seconds: 13,
    lead: 0.05,
    voice: { inherit: "small-loan" },
    script: [
      [3.4, (_, rig) => Object.assign(rig.pointer, { x: 560, y: 350 })],
      [3.5, (_, rig) => rig.move(322, 254, 900)],
      [4.8, (_, rig) => rig.click(322, 254)],
      [6.2, (_, rig) => rig.move(118, 190, 900)],
      [8, (_, rig) => rig.click(118, 190)],
    ],
  },

  casino: {
    seconds: 5,
    save: reach("casinos", {
      cabinet: { "roy-cohn": { level: 4 }, "ivana-trump": { level: 2 } },
      seats: ["roy-cohn", "ivana-trump"],
    }),
    voice: { "property/casino": "king-of-debt-b" },
    script: [[0.2, (scene) => scene.buyProperty("casino")], ...clicking(0, 0.9)],
  },
  chicago: {
    seconds: 5,
    save: reach("apprentice", {
      cash: 9e10,
      cabinet: {
        "michael-cohen": { level: 2 },
        omarosa: { level: 2 },
        "the-children": { level: 2 },
      },
      seats: ["michael-cohen", "omarosa", "the-children"],
      mechanics: { ...READ, posting: { typed: 60, posts: 1 } },
    }),
    voice: { "property/chicago": "big-ego" },
    script: [[0.2, (scene) => scene.buyProperty("chicago")], ...clicking(0, 0.9)],
  },
  wall: {
    seconds: 6,
    save: reach("first-term", { cash: 9e12, ...STAFF["first-term"], mechanics: READ }),
    voice: { "property/wall": "mexico-pay" },
    script: [[0.2, (scene) => scene.buyProperty("wall")], ...clicking(0, 0.9)],
  },
  "mar-a-lago": {
    seconds: 5,
    save: reach("exile", { ...STAFF.exile, mechanics: READ }),
    voice: { "property/mar-a-lago": "as-president-declassified" },
    script: [[0.2, (scene) => scene.buyProperty("mar-a-lago")], ...clicking(0, 0.9)],
  },
  "to-casinos": {
    seconds: 6,
    save: reach("trust-fund-kid", {
      cash: 3e5,
      mintTier: 3,
      seats: ["fred-trump", "roy-cohn"],
      cabinet: { "fred-trump": { level: 3 }, "roy-cohn": { level: 2 } },
    }),
    voice: { "era-casinos": "building-like-this" },
    script: [
      ...clicking(0, 0.3),
      [0.3, (scene) => scene.closeEra()],
      [2.95, (_, rig) => rig.key(" ")],
      ...clicking(3.5, 6),
    ],
  },
  "to-golden-age": {
    seconds: 5,
    save: reach("second-term", { cash: 9e22, ...STAFF["golden-age"], mechanics: READ }),
    voice: { "era-golden-age": "golden-age-rally" },
    script: [
      [0.3, (scene) => scene.closeEra()],
      [2.2, (_, rig) => rig.key(" ")],
    ],
  },
  /** Somebody playing it: clicking him, then spending it in the shop, then clicking again. */
  play: {
    seconds: 7,
    seed: 21,
    save: reach("apprentice", {
      cash: 1.6e8,
      mintTier: 6,
      cabinet: {
        "michael-cohen": { level: 2 },
        omarosa: { level: 2 },
        "the-children": { level: 2 },
      },
      seats: ["michael-cohen", "omarosa", "the-children"],
      properties: {
        golf: { owned: 4, upgrades: 0 },
        licensed: { owned: 2, upgrades: 0 },
      },
      mechanics: { ...READ, posting: { typed: 10, posts: 1 } },
    }),
    voice: { click: ["greedy"] },
    before: (scene, rig) => {
      const { x, y } = scene.trump.handPoint;
      Object.assign(rig.pointer, { x: x + 6, y: y - 10, shown: true });
    },
    script: [
      [0.2, (scene) => scene.audio.speak("click")],
      ...clicking(0.1, 2.5, 0.115),
      [
        2.6,
        (scene, rig) => {
          const shelf = scene.shop.items.filter(({ button }) => button.visible && button.ready);
          const buy = shelf.find(({ item }) => item.smallIcon === "golf") ?? shelf[0];
          rig.wanted = buy.button.centre;
          rig.move(rig.wanted.x + 12, rig.wanted.y + 4, 420);
        },
      ],
      ...[3.15, 3.4, 3.65].map((when) => [when, (_, rig) => rig.press(rig.wanted)]),
      [
        3.9,
        (scene, rig) => rig.move(scene.trump.handPoint.x + 6, scene.trump.handPoint.y - 10, 380),
      ],
      ...clicking(4.35, 6.9, 0.115),
    ],
  },

  hire: {
    seconds: 5,
    seed: 22,
    save: reach("first-term", { cash: 5e12, ...STAFF["first-term"], mechanics: READ }),
    voice: { hire: "best-people" },
    script: [[0.3, (_, rig) => rig.key("s")], ...clicking(1.4, 4.5, 0.11)],
  },
  fire: {
    seconds: 9,
    save: reach("first-term", {
      cash: 5e12,
      ...STAFF["first-term"],
      seats: ["the-children", "mike-pence", "anthony-scaramucci", "rudy-giuliani"],
      cabinet: {
        ...STAFF["first-term"].cabinet,
        "anthony-scaramucci": { level: 1, earned: 9e12, served: 10.2 },
      },
      mechanics: READ,
    }),
    voice: { fire: "youre-fired-rod" },
    script: [[2, (scene) => scene.fire("anthony-scaramucci")]],
  },
  jail: {
    seconds: 7,
    save: reach("exile", {
      ...STAFF.exile,
      cabinet: { ...STAFF.exile.cabinet, "allen-weisselberg": { level: 6, served: 199.4 } },
      mechanics: READ,
    }),
    voice: { "cabinet/allen-out": "very-innocent-man" },
  },

  post: {
    seconds: 6,
    save: reach("second-term", {
      ...STAFF["second-term"],
      mechanics: {
        ...READ,
        posting: { typed: 138, posts: 9, seen: upTo("MAKE CRIME ILLEGAL AGAIN!") },
      },
    }),
    script: [...clicking(0, 0.5), [0.7, (_, rig) => rig.key("p")], ...clicking(1.6, 5.5, 0.11)],
  },

  covfefe: {
    seconds: 6,
    /** Six minutes past midnight, when it happened. */
    at: Date.parse("2026-12-23T00:06:00-05:00"),
    save: reach("first-term", { ...STAFF["first-term"], mechanics: READ }),
    voice: { "visitors/covfefe": "i-hear-covfefe" },
    before: (_, rig) => rig.slot("visitors", { now: "covfefe", left: 9, hits: 0, taken: 0 }),
    script: [[0.8, (_, rig) => rig.key("e")]],
  },
  penguins: {
    seconds: 6,
    save: reach("second-term", { ...STAFF["second-term"], mechanics: READ }),
    voice: { "visitors/penguins": "i-love-tariffs" },
    before: (_, rig) => rig.slot("visitors", { now: "penguins", left: 9, hits: 0, taken: 0 }),
    script: [0.5, 0.75, 1, 1.25, 1.5].map((when) => [when, (_, rig) => rig.key("e")]),
  },
  launch: {
    seconds: 6,
    save: reach("exile", { cash: 5e18, ...STAFF.exile, mechanics: READ }),
    voice: { "grift/watches": "love-gold-diamonds" },
    before: (scene) => scene.shop.show("grifts"),
    script: [
      [
        0.4,
        (scene, rig) =>
          rig.press(
            scene.shop.items.find(({ item }) => item.icon === "grift/watches").button.centre,
          ),
      ],
    ],
  },
  collapse: {
    seconds: 6,
    save: reach("exile", {
      cash: 5e18,
      ...STAFF.exile,
      mechanics: {
        ...READ,
        grift: { collapses: 1, launches: { watches: 1 }, running: { watches: 23 } },
      },
    }),
    before: (scene) => scene.shop.show("grifts"),
  },

  court: {
    seconds: 9,
    save: reach("exile", {
      ...STAFF.exile,
      mechanics: { ...READ, heat: { news: 900, landed: 1, heat: 97 } },
    }),
    voice: { "heat/hush-money": "rigged-trial", "heat/fake-news": "very-fake-news" },
    script: [
      [
        0.3,
        (_, rig) =>
          rig.slot("heat", {
            heat: 100,
            trial: { id: "hush-money", seconds: 14, size: 1, delays: 0 },
            tried: ["hush-money"],
          }),
      ],
      ...Array.from({ length: 21 }, (_, i) => [4.6 + i * 0.09, (_scene, rig) => rig.key("x")]),
      [6.6, (_, rig) => rig.slot("heat", { shouting: 0.05 })],
    ],
  },

  america: {
    seconds: 7,
    save: reach("golden-age", won),
    before: (_, rig) => rig.skip(150),
    lead: 0,
    voice: { "golden-age/named": "my-name-is-on-it" },
    script: [[0.7, (scene) => scene.audio.speak("golden-age/named")]],
  },
  judge: { seconds: 6, save: reach("golden-age", won), before: turnTo(3), lead: 0 },
  arch: { seconds: 6, save: reach("golden-age", won), before: turnTo(5), lead: 0 },
  bill: {
    seconds: 11,
    save: reach("golden-age", won),
    voice: { "bankruptcy/declared": "never-bankrupt-b" },
    before: turnTo(7),
    lead: 0,
    script: [
      [0.9, (_, rig) => Object.assign(rig.pointer, { x: 470, y: 330 })],
      [1, (_, rig) => rig.move(322, 268, 1100)],
      [3.6, (_, rig) => (rig.tall ? rig.click(180, 398) : rig.click(322, 268))],
      [3.8, (_, rig) => (rig.pointer.shown = false)],
    ],
  },
};
