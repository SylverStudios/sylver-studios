import type { Tip } from "../../content/tips.ts";
import type { GameState } from "../../economy/economy.ts";
import {
  FRENZY,
  frenzy,
  FULL,
  isNight,
  isReady,
  MARK_PAYS,
  marks,
  MOST_MARKS,
  NIGHT,
  nextPost,
  onTruthSocial,
  PER_MARK,
  perClick,
  postedAtNight,
  posting,
  strength,
} from "./model.ts";
import type { Post } from "./model.ts";

export const clockTime = (hour: number, minute: number): string =>
  `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** When he posted it, the way the post itself says it: "3:51 AM - MAY 10, 2013". */
export function stamp({ posted }: Post): string {
  const [year, month, day, hour, minute] = posted.split(/[-T:]/).map(Number);
  return `${clockTime(hour!, minute!)} - ${MONTHS[month! - 1]} ${day}, ${year}`;
}

/** What the phone says when you ask it. */
export function phoneTip(state: GameState, hour: number): Tip {
  const truth = onTruthSocial(state);
  const title = truth ? "TRUTH SOCIAL" : "YOUR PHONE";
  const now = frenzy(state);
  if (now) {
    return {
      title: "ALL CAPS FRENZY",
      body: `Everything pays X${now.multiplier} for ${Math.ceil(now.secondsLeft)} more seconds. You are too busy counting likes to type.`,
    };
  }
  const alsoAtNight = postedAtNight(nextPost(state, hour))
    ? " You really sent this one in the small hours."
    : "";
  const night = isNight(hour)
    ? ` It is after midnight, so it pays X${NIGHT.bonus} on top.${alsoAtNight}`
    : ` Between midnight and ${NIGHT.until} a.m. posts pay double.`;
  if (isReady(state)) {
    const more =
      marks(state) < MOST_MARKS
        ? ` Every ${PER_MARK} more letters add an exclamation mark, and X${MARK_PAYS} more.`
        : " There is no room for another exclamation mark.";
    return {
      title: "READY TO POST",
      body: `Everything pays X${strength(state, hour)} for ${FRENZY.seconds} seconds.${more}${night}`,
    };
  }
  const speed = truth
    ? `They banned you from Twitter, so you own this one. Each click types ${perClick(state)} letters.`
    : "Each click types a letter.";
  return {
    title,
    body: `${speed} At ${FULL} you can post it, and everything pays X${FRENZY.multiplier} for ${FRENZY.seconds} seconds. ${FULL - posting.of(state).typed} to go.${night}`,
  };
}
