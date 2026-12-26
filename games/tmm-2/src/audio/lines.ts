import { PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import type { Lines } from "./voice.ts";

const BARK = { rank: "bark" } as const;
const MOMENT = { quietMs: 0, rank: "moment" } as const;
const CURTAIN = { quietMs: 0, rank: "showpiece" } as const;

/** What suits each property. Nothing says these now: they are kept for the eras to come, and not loaded. */
const PITCHES = {
  tenement: ["buildings-all-over", "largest-developer", "father-happy-with-me"],
  "grand-hyatt": ["great-deals", "own-this-town", "making-deals-young"],
  casino: ["great-job-for-my-company", "hell-of-a-lot", "king-of-debt-b"],
  shuttle: ["airline-i-sold", "took-over-airports", "beautiful-thing"],
  golf: ["best-courses", "nk-golf", "grass", "grass-any-human"],
  licensed: ["my-name-is-on-it", "building-like-this", "let-them-talk"],
  chicago: ["largest-developer", "big-ego", "massive-huge"],
  "dc-hotel": ["under-budget", "nk-debt", "beautiful-thing"],
  wall: ["build-great-wall", "mexico-pay", "wall-ten-feet-higher"],
  rally: ["turn-the-cameras", "few-means-three", "poorly-educated"],
  "mar-a-lago": ["chocolate-cake", "modest-person", "nice-person"],
  "truth-social": ["nk-facebook", "let-them-talk", "nobody-ever-seen"],
  "gold-card": ["this-is-a-gold-card", "very-very-profitable", "trillion-lot-of-money"],
  ballroom: ["beautiful-sound", "music-to-my-ears", "sound-of-money"],
} satisfies Record<PropertyId, ReadonlyArray<string>>;

/** What Trump says and when. Every line is a real recording of him. */
export const VOICE_LINES = {
  inherit: { clips: ["small-loan"], ...MOMENT },
  "welcome-back": { clips: ["do-you-miss-me", "great-to-be-back"], ...MOMENT },
  click: {
    clips: [
      "im-really-rich",
      "excuse-me-debate",
      "own-money",
      "hell-of-a-lot",
      "most-people-love-me",
      "all-basically-a-game",
      "ambition-bad-word",
      "no-ambition",
      "dont-need-money",
    ],
    eras: {
      casinos: [
        "beauty-of-me",
        "nobody-knows-worth",
        "proud-of-net-worth",
        "zero-idea",
        "lousy-tipper",
        "doing-damn-well",
        "art-not-worth-much",
        "mind-one-percent",
      ],
      apprentice: [
        "greedy",
        "greatest-jobs-president",
        "i-love-china",
        "taking-on-china",
        "shoot-somebody",
        "winning-temperament",
        "not-a-brag",
        "much-more-humble",
        "least-racist",
      ],
      "first-term": [
        "chosen-one",
        "tim-apple",
        "tremendously-wet",
        "standpoint-of-water",
        "big-water",
        "raking-and-cleaning",
        "took-over-airports",
        "always-look-orange",
        "hair-perfect",
        "disinfectant",
        "slow-the-testing",
        "space-force",
        "no-more-cows",
        "bing-bing-bong",
      ],
      exile: ["your-retribution", "other-than-day-one", "magnets", "hot-dogs", "all-man"],
      "second-term": [
        "everythings-computer",
        "two-dolls",
        "tariff-beautiful-word",
        "dont-have-the-cards",
        "drill-baby-drill",
        "countries-kissing-my-ass",
        "beautiful-hair-shower",
        "drip-drip-drip",
        "manifest-destiny",
      ],
      "golden-age": ["very-beautiful-face", "trillion-lot-of-money"],
    },
    quietMs: 20_000,
    chance: 0.08,
    ...BARK,
  },
  /** Alone with his thoughts, which are about what he knows. */
  idle: {
    clips: ["nk-money", "nk-taxes", "nk-banks", "nk-debt", "nk-construction", "nk-game"],
    eras: {
      casinos: ["nk-tell-you", "nk-every-angle", "nk-system", "nobody-knows-system"],
      apprentice: [
        "nk-apprentice",
        "nk-polls",
        "nk-politicians",
        "nk-contributions",
        "nk-campaign-finance",
        "nk-facebook",
        "nk-isis",
        "nk-offense-defense",
        "nk-other-side",
      ],
      "first-term": [
        "nk-technology",
        "nk-technology-anybody",
        "nk-drones",
        "nk-courts",
        "nk-steelworkers",
        "nk-infrastructure",
        "nk-environment",
        "nk-renewables",
        "nk-trade",
        "nk-russians",
        "nk-comprehend",
        "very-good-brain",
      ],
    },
    quietMs: 75_000,
    ...BARK,
  },
  frenzy: {
    clips: ["win-so-much", "tired-of-winning", "best-words", "need-money", "hell-of-a-lot"],
    eras: { apprentice: ["greedy", "bing-bing-bong"] },
    quietMs: 10_000,
  },
  buy: {
    clips: ["big-ego", "beautiful-thing", "own-money", "great-deals", "nobody-ever-seen"],
    eras: {
      casinos: ["building-like-this", "king-of-debt-b"],
      "first-term": ["under-budget", "nk-construction"],
      "second-term": ["trillion-lot-of-money"],
    },
    quietMs: 14_000,
    chance: 0.35,
    ...BARK,
  },
  "cannot-afford": {
    clips: ["dont-have-the-money", "very-sad", "not-going-to-happen", "so-sad", "need-money"],
    quietMs: 9000,
  },
  mint: {
    clips: ["tremendous-income", "massive-huge", "stable-genius", "i-beat-china"],
    eras: {
      casinos: ["im-really-rich", "beauty-of-me"],
      apprentice: ["love-gold-diamonds", "winning-like-nobody"],
    },
    ...MOMENT,
    inOrder: true,
  },
  "own-face": {
    clips: ["very-beautiful-face", "trillion-lot-of-money"],
    from: "golden-age",
    ...MOMENT,
    inOrder: true,
  },
  hire: { clips: ["best-people", "unbelievable-job", "fantastic-job"], quietMs: 0 },
  father: {
    clips: [
      "love-my-father",
      "very-small-loan",
      "learned-from-father",
      "small-loan",
      "father-tough-guy",
      "great-negotiator-dad",
    ],
    quietMs: 0,
    inOrder: true,
  },
  fire: {
    clips: ["youre-fired-rod", "youre-fired-dennis", "youre-fired-anand"],
    eras: { exile: ["fired-get-out"] },
    ...CURTAIN,
  },
  "sound-check": { clips: ["im-really-rich"], quietMs: 0 },
  "good-riddance": { clips: ["hell-out-of-here", "showboat", "thats-enough"], ...MOMENT },
  "era-casinos": { clips: ["building-like-this"], from: "casinos", ...CURTAIN },
  "era-apprentice": { clips: ["billions-in-debt"], from: "apprentice", ...CURTAIN },
  "era-first-term": { clips: ["wow-group-of-people"], from: "first-term", ...CURTAIN },
  "era-exile": { clips: ["back-in-some-form", "frankly-we-won"], from: "exile", ...CURTAIN },
  "era-second-term": { clips: ["golden-age"], from: "second-term", ...CURTAIN },
  "era-golden-age": { clips: ["golden-age-rally"], from: "golden-age", ...CURTAIN },
  "farewell-dad": { clips: ["own-money", "great-negotiator-dad"], ...MOMENT },
  "farewell-self": {
    clips: ["consultant-is-myself", "speaking-with-myself", "smart-person"],
    ...MOMENT,
  },
  /** What he really said about a card, once he has answered it the way he did. */
  "card/full-page": { clips: ["both-sides-of-that"], from: "casinos", ...MOMENT },
  "card/40-wall-street": { clips: ["and-now-its-the-tallest"], from: "casinos", ...MOMENT },
  "card/charlottesville": { clips: ["largest-wineries"], from: "first-term", ...MOMENT },
  "card/case-187": { clips: ["go-home-love-you"], from: "first-term", ...MOMENT },
  /** What he said about a thing, when he buys it. */
  "thing/fight-shoes": { clips: ["get-my-shoes"], from: "exile", ...MOMENT },
  "card/the-tape": { clips: ["locker-room-talk"], from: "first-term", ...MOMENT },
  "card/the-briefings": {
    clips: ["like-a-miracle", "play-it-down", "no-responsibility"],
    from: "first-term",
    ...MOMENT,
  },
  "card/case-liberation": { clips: ["tariff-beautiful-word"], from: "second-term", ...MOMENT },
  "card/case-free-plane": { clips: ["stupid-person-plane"], from: "second-term", ...MOMENT },
  "card/case-group-chat": { clips: ["dont-know-signal"], from: "second-term", ...MOMENT },
  "card/case-elon": { clips: ["elon-very-disappointed"], from: "second-term", ...MOMENT },
  "card/case-tariff-ruling": { clips: ["ashamed-of-court"], from: "second-term", ...MOMENT },
  "card/case-dividend": { clips: ["two-dolls"], from: "second-term", ...MOMENT },
  "card/ballroom": { clips: ["beautiful-sound"], from: "second-term", ...MOMENT },
  "card/case-georgia": { clips: ["find-votes"], from: "first-term", ...MOMENT },
} satisfies Record<string, Lines>;

/** The same, as "property/<id>". */
export const PROPERTY_LINES: ReadonlyArray<[string, Lines]> = Object.values(PROPERTIES).map(
  ({ id, opens }) => [
    `property/${id}`,
    { clips: PITCHES[id], from: opens, ...MOMENT, inOrder: true },
  ],
);
