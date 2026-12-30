import { idsOf } from "../command.ts";

/** Everybody who can play, and what they do. All of them click four times a second, but for those who are about clicking. */
export const PLAYERS = {
  good: "The game's own good player, who buys by what pays back soonest. The pacing test plays him",
  thinks: "Reads every figure and decides at once",
  ponders: "The same, but stands still for ten seconds for each thing he buys",
  grabs: "Buys any thing he can pay for. Good with his cronies",
  careless: "Buys anything at all, cronies and raises too",
  "no-raises": "Thinks, and never gives a raise",
  "all-raises": "Thinks, and gives every raise he can pay for",
  "no-rehires": "Thinks, and never takes anybody back",
  neglects:
    "Buys well, but overlooks half of the cronies who turn up, hires the rest 90 seconds late, never gives a raise, and leaves an empty place for four and a half minutes longer than he has to",
  ignores: "Buys well, and never hires anybody",
  "late-hires": "Buys well, and hires everybody who turns up 90 seconds late",
  "misses-half": "Buys well, and overlooks half of the cronies who turn up",
  "slow-rehires": "Buys well, and takes anybody back four and a half minutes later than he could",
  "gives-no-raise": "Buys well, and never gives a raise",
  "lets-them-flip": "Buys well, and never fires anybody in time",
  fast: "Thinks, and clicks ten times a second",
  "clicks-once": "Buys well, and clicks once a second",
  "clicks-ten": "Buys well, and clicks ten times a second",
  "never-clicks": "Buys well, and never clicks again once he owns something",
  reads:
    "Never clicks once he owns something, and stops to read every moment with its story, every card, every introduction and every curtain, at 238 words a minute",
  "reads-more": "The same, with one and a half times as much to read",
  "in-order": "Buys the first row of the shop he can pay for",
  "only-new": "Never uses UPGRADE",
  "as-he-did": "Buys well, and answers every card as Trump really did",
  hopeless: "Buys well, gives the worst answers and fires nobody",
} as const;

export type PlayerId = keyof typeof PLAYERS;
export const PLAYER_IDS = idsOf(PLAYERS);
