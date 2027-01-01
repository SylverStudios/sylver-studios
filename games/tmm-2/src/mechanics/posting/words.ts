import type { Tip } from "../../content/tips.ts";
import type { GameState } from "../../economy/economy.ts";
import { rates } from "../../economy/economy.ts";
import { shortMoney } from "../../economy/format.ts";
import {
  FRENZY,
  frenzy,
  FULL,
  isBanned,
  isNight,
  isReady,
  marks,
  MOST_MARKS,
  NIGHT,
  nextPost,
  onTruthSocial,
  PER_MARK,
  postedAtNight,
  posting,
  strength,
} from "./model.ts";
import type { Post } from "./model.ts";

export const clockTime = (hour: number, minute: number): string =>
  `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const partsOf = ({ posted }: Post): ReadonlyArray<number> => posted.split(/[-T:]/).map(Number);

/** The day he posted it: "MAY 10, 2013". */
export function day(post: Post): string {
  const [year, month, date] = partsOf(post);
  return `${MONTHS[month! - 1]} ${date}, ${year}`;
}

/** When he posted it, the way the post itself says it: "3:51 AM - MAY 10, 2013". */
export function stamp(post: Post): string {
  const [, , , hour, minute] = partsOf(post);
  return `${clockTime(hour!, minute!)} - ${day(post)}`;
}

export const appOf = ({ url }: Post): string =>
  url.includes("truthsocial") ? "TRUTH SOCIAL" : "TWITTER";

/** The way the app shortens it: "237K", "1,409". */
export const brief = (count: number): string =>
  count < 10_000 ? count.toLocaleString("en-US") : `${Math.floor(count / 1000)}K`;

/** "67K REPOSTS, 237K LIKES", or as much of that as an archive has. */
export const counted = ({ reposts, likes }: Post): string =>
  [
    reposts !== undefined && `${brief(reposts)} REPOSTS`,
    likes !== undefined && `${brief(likes)} LIKES`,
  ]
    .filter((part) => part !== false)
    .join(", ");

/** What posting it would add to what he makes in a second. */
const brings = (state: GameState, hour: number): string =>
  shortMoney(rates(state).perSecond * (strength(state, hour) - 1));

/** What the phone says when you ask it. */
export function phoneTip(state: GameState, hour: number): Tip {
  if (isBanned(state)) {
    return {
      title: "Your phone",
      body: "Twitter closed your account on January 8, 2021. Buy Truth Social, and you can post again.",
    };
  }
  if (frenzy(state)) {
    return {
      title: "Your phone",
      body: "Everybody is reading what you posted. You are too busy counting likes to type.",
    };
  }
  const alsoAtNight = postedAtNight(nextPost(state, hour))
    ? " You really sent this one in the small hours."
    : "";
  const night = isNight(hour)
    ? ` It is after midnight, so it pays double.${alsoAtNight}`
    : ` Between midnight and ${NIGHT.until} a.m. a post pays double.`;
  const { typed } = posting.of(state);
  if (isReady(state)) {
    const next = FULL + PER_MARK * (marks(state) + 1);
    const more =
      marks(state) < MOST_MARKS
        ? ` At ${next} letters it gets an exclamation mark, and pays more: ${next - typed} to go.`
        : " There is no room for another exclamation mark.";
    return {
      title: "Ready to post",
      body: `It brings you ${brings(state, hour)} more a second for ${FRENZY.seconds} seconds.${more}${night}`,
    };
  }
  const speed = onTruthSocial(state)
    ? "They banned you from Twitter, so you own this one. It types twice as fast as you click."
    : "It types as you click yourself.";
  return {
    title: onTruthSocial(state) ? "Truth Social" : "Your phone",
    body: `${speed} At ${FULL} letters you can post it: ${Math.max(0, FULL - typed)} to go. It brings you ${brings(state, hour)} more a second for ${FRENZY.seconds} seconds.${night}`,
  };
}
