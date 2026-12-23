import type { Lines, VoiceMoment } from "../../audio/voice.ts";

const pitch = (...clips: ReadonlyArray<string>): Lines => ({
  clips,
  quietMs: 0,
  inOrder: true,
  rank: "moment",
});

/** What he says at a launch, where a recording fits the goods. */
export const PITCHES = {
  "grift/board-game": pitch("my-new-game"),
  "grift/ties": pitch("i-beat-china"),
  "grift/trump-ice": pitch("supply-the-water"),
  "grift/trump-magazine": pitch("trump-magazine"),
  "grift/trump-vodka": pitch("dont-drink-vodka"),
  "grift/trump-university": pitch("hand-picked", "teach-success"),
  "grift/trump-network": pitch("network-long-shot", "doing-damn-well"),
  "grift/trump-steaks": pitch("raised-the-stakes", "best-steaks", "trump-steaks-50-bucks"),
  "grift/american-idea": pitch("concepts-of-a-plan"),
  "grift/defense-fund": pitch("billions-x3"),
  "grift/trump-cards": pitch("favorite-president", "dinner-with-me", "ninety-nine-dollars", "knockout-suit", "great-christmas-gift", "better-than-washington"),
  "grift/sneakers": pitch("sneaker-twelve-years", "sneakerheads", "real-gold"),
  "grift/bible": pitch("need-a-bible"),
  "grift/truth-social": pitch("never-bankrupt-b"),
  "grift/watches": pitch("love-gold-diamonds", "watch-number-one", "lot-of-diamonds", "trump-time"),
  "grift/meme-coin": pitch("crypto-president", "very-beautiful-face"),
  "grift/trump-phone": pitch("real-gold"),
  "grift/wlfi": pitch("big-crypto-person"),
} satisfies Readonly<Record<`grift/${string}`, Lines>>;

export const pitchOf = (id: string): VoiceMoment =>
  Object.hasOwn(PITCHES, `grift/${id}`) ? `grift/${id}` : "grift/pitch";
