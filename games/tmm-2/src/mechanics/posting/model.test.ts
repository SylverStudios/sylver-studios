import { describe, expect, it } from "vite-plus/test";
import { advance, click, createGame, rates, restart } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import type { EraId } from "../../economy/eras.ts";
import { defineMechanic, defineSlot } from "../../economy/mechanic.ts";
import type { GameEvent } from "../../economy/mechanic.ts";
import { install } from "../../economy/mechanics.ts";
import { works } from "../works/model.ts";
import { object } from "valibot";
import {
  FRENZY,
  frenzy,
  FULL,
  goal,
  MARK_PAYS,
  marks,
  MOST_MARKS,
  nextPost,
  PER_MARK,
  post,
  postedAtNight,
  posting,
} from "./model.ts";
import type { Post } from "./model.ts";
import posts from "./posts.json";

const NOON = 12;
const LATE = 3;

const during = (era: EraId, typed = 0): GameState =>
  works.put(posting.put({ ...createGame(), era }, { typed }), { done: ["truth-social"] });

const clicks = (state: GameState, times: number): GameState =>
  Array.from({ length: times }).reduce<GameState>(click, state);

const pays = (hour: number) => frenzy(post(during("apprentice", FULL), hour)!)?.multiplier;

describe("the meter", () => {
  it("stays put until he gets a phone", () => {
    expect(posting.of(clicks(during("casinos"), 5)).typed).toBe(0);
    expect(posting.of(clicks(during("apprentice"), 5)).typed).toBe(5);
  });

  it("fills twice as fast once he owns the place", () => {
    expect(posting.of(clicks(during("first-term"), 10)).typed).toBe(10);
    expect(posting.of(clicks(during("exile"), 10)).typed).toBe(20);
  });

  it("will not send half a thought", () => {
    expect(post(during("apprentice", FULL - 1), NOON)).toBeNull();
    expect(post(click(during("apprentice", FULL - 1)), NOON)).not.toBeNull();
  });

  it("adds exclamation marks if he keeps typing, up to three", () => {
    expect(marks(during("apprentice", FULL + PER_MARK - 1))).toBe(0);
    expect(marks(during("apprentice", FULL + PER_MARK))).toBe(1);
    const shouting = clicks(during("exile", FULL), 500);
    expect(marks(shouting)).toBe(MOST_MARKS);
    expect(frenzy(post(shouting, NOON)!)?.multiplier).toBe(
      FRENZY.multiplier + MARK_PAYS * MOST_MARKS,
    );
  });
});

describe("the count", () => {
  it("is toward a post, and then toward the next exclamation mark", () => {
    const goals = [0, 140, 141, 210, 211, 281, 350].map((typed) => goal(during("exile", typed)));
    expect(goals).toEqual([140, 140, 210, 210, 280, 350, 350]);
  });
});

describe("a post", () => {
  it("multiplies everything for a while, then stops", () => {
    const before = during("apprentice", FULL);
    const after = post(before, NOON)!;
    expect(rates(after).perClick).toBeCloseTo(rates(before).perClick * FRENZY.multiplier);
    const over = advance(after, FRENZY.seconds);
    expect(frenzy(over)).toBeNull();
    expect(rates(over).perClick).toBeCloseTo(rates(before).perClick);
  });

  it("leaves him too busy to type the next one until it is over", () => {
    const after = clicks(post(during("apprentice", FULL), NOON)!, 20);
    expect(posting.of(after).typed).toBe(0);
    expect(posting.of(click(advance(after, FRENZY.seconds))).typed).toBe(1);
  });

  it("pays double between midnight and five", () => {
    expect([23, 0, 4, 5].map(pays)).toEqual([2.5, 5, 5, 2.5]);
  });

  it("tells the other mechanics, louder for more exclamation marks", () => {
    const heard: Array<GameEvent> = [];
    const uninstall = install(
      defineMechanic(defineSlot("ear", {}, object({})), {
        unlock: "first-term",
        react: (state, event) => {
          heard.push(event);
          return state;
        },
      }),
    );
    post(during("apprentice", FULL), NOON);
    post(during("first-term", FULL + PER_MARK), NOON);
    uninstall();
    expect(heard).toEqual([{ type: "mechanic", from: "posting", what: "posted" }]);
  });

  it("keeps the tally when he starts over, but not the draft", () => {
    const after = click(advance(post(during("apprentice", FULL), LATE)!, FRENZY.seconds));
    expect(posting.of(restart(after))).toMatchObject({ typed: 0, posts: 1, nightPosts: 1 });
  });
});

const run = (era: EraId, times: number, hour: number): Array<Post> => {
  let state = during(era);
  return Array.from({ length: times }, () => {
    const next = nextPost(state, hour);
    state = advance(post(posting.put(state, { typed: FULL }), hour)!, FRENZY.seconds);
    return next;
  });
};

describe("what he posts", () => {
  it("does not repeat until everything from the era has run, and then starts over", () => {
    const all = posts.filter(({ era }) => era === "apprentice");
    const shown = run("apprentice", all.length + 2, NOON).map(({ url }) => url);
    expect(new Set(shown).size).toBe(all.length);
    expect(shown.slice(all.length)).toEqual(shown.slice(0, 2));
  });

  it("is something he sent at night, if it is night", () => {
    for (const era of ["apprentice", "first-term", "exile", "second-term"] as const) {
      expect(run(era, 5, LATE).every(postedAtNight), era).toBe(true);
    }
  });

  it("comes from Twitter until they ban him, and from Truth Social after", () => {
    for (const { era, posted, url, text } of posts) {
      const truth = era === "exile" || era === "second-term";
      expect(url, text).toMatch(
        truth
          ? /^https:\/\/truthsocial\.com\/@realDonaldTrump\/\d+$/
          : /^https:\/\/twitter\.com\/realDonaldTrump\/status\/\d+$/,
      );
      expect(posted < "2021-01-09", text).toBe(!truth);
      expect(posted, text).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
      expect(text.length).toBeLessThanOrEqual(160);
    }
    expect(new Set(posts.map(({ url }) => url)).size).toBe(posts.length);
  });
});
