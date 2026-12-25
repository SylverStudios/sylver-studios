import type { EraId } from "../../economy/eras.ts";
import type { Lines, VoiceMoment } from "../../audio/voice.ts";

const pitch = (from: EraId, ...clips: ReadonlyArray<string>): Lines => ({
  from,
  clips,
  quietMs: 0,
  inOrder: true,
  rank: "moment",
});

/** What he says at a launch, where a recording fits the goods. */
export const PITCHES = {
  "grift/board-game": pitch("apprentice", "my-new-game"),
  "grift/ties": pitch("apprentice", "i-beat-china"),
  "grift/trump-ice": pitch("apprentice", "supply-the-water"),
  "grift/trump-magazine": pitch("apprentice", "trump-magazine"),
  "grift/trump-vodka": pitch("apprentice", "dont-drink-vodka"),
  "grift/trump-university": pitch("apprentice", "hand-picked", "teach-success"),
  "grift/trump-network": pitch("apprentice", "network-long-shot", "doing-damn-well"),
  "grift/trump-steaks": pitch(
    "apprentice",
    "raised-the-stakes",
    "best-steaks",
    "trump-steaks-50-bucks",
  ),
  "grift/american-idea": pitch("first-term", "concepts-of-a-plan"),
  "grift/defense-fund": pitch("first-term", "billions-x3"),
  "grift/trump-cards": pitch(
    "exile",
    "favorite-president",
    "dinner-with-me",
    "ninety-nine-dollars",
    "knockout-suit",
    "great-christmas-gift",
    "better-than-washington",
  ),
  "grift/sneakers": pitch("exile", "sneaker-twelve-years", "sneakerheads", "real-gold"),
  "grift/bible": pitch("exile", "need-a-bible"),
  "grift/truth-social": pitch("exile", "never-bankrupt-b"),
  "grift/watches": pitch(
    "exile",
    "love-gold-diamonds",
    "watch-number-one",
    "lot-of-diamonds",
    "trump-time",
  ),
  "grift/meme-coin": pitch("second-term", "crypto-president", "very-beautiful-face"),
  "grift/trump-phone": pitch("second-term", "real-gold"),
  "grift/wlfi": pitch("second-term", "big-crypto-person"),
} satisfies Readonly<Record<`grift/${string}`, Lines>>;

export const pitchOf = (id: string): VoiceMoment =>
  Object.hasOwn(PITCHES, `grift/${id}`) ? `grift/${id}` : "grift/pitch";
