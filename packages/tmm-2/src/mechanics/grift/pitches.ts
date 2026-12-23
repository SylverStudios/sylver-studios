import type { Lines, VoiceMoment } from "../../audio/voice.ts";

const line = (clip: string): Lines => ({ clips: [clip], quietMs: 0 });

/** What he says at a launch, where a recording fits the goods. */
export const PITCHES = {
  "grift/ties": line("i-beat-china"),
  "grift/trump-steaks": line("best-steaks"),
  "grift/trump-university": line("teach-success"),
  "grift/american-idea": line("concepts-of-a-plan"),
  "grift/defense-fund": line("billions-x3"),
  "grift/sneakers": line("real-gold"),
  "grift/truth-social": line("never-bankrupt-b"),
  "grift/meme-coin": line("rich-as-hell"),
  "grift/trump-phone": line("real-gold"),
} satisfies Readonly<Record<`grift/${string}`, Lines>>;

export const pitchOf = (id: string): VoiceMoment =>
  Object.hasOwn(PITCHES, `grift/${id}`) ? `grift/${id}` : "grift/pitch";
