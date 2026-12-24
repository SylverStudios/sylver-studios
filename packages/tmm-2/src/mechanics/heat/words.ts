import type { Tip } from "../../content/tips.ts";
import { PROPERTIES } from "../../economy/balance.ts";
import type { PropertyId } from "../../economy/balance.ts";
import type { GameState } from "../../economy/economy.ts";
import { factor, shortMoney } from "../../economy/format.ts";
import { dated } from "../grift/words.ts";
import {
  DELAY,
  dossier,
  frozenProperty,
  FULL,
  heat,
  IMMUNITY,
  judgment,
  LAWYERS,
  love,
  PENALTIES,
  penaltyOf,
  SAFE,
  SHOUT,
  shoutPower,
  shunned,
  spared,
} from "./model.ts";
import type { Case, File, Penalty } from "./model.ts";

/** What he said, and when. */
export const answerOf = ({ answer }: Case): string | null =>
  answer ? `“${answer.text}” ${dated(answer.date)}` : null;

export const propertyName = (id: PropertyId): string => PROPERTIES[id].name;

const seconds = (left: number): string => `${Math.ceil(left)}`;

const long = (state: GameState, penalty: Exclude<Penalty, "judgment">, size: number): string =>
  `${Math.round(PENALTIES[penalty] * size * spared(state))}`;

/** What it will do to him if it lands, on one line. */
export function threat(state: GameState, { id, size }: File): string {
  const penalty = penaltyOf(id);
  switch (penalty) {
    case "judgment":
      return `YOU PAY ${shortMoney(judgment(state, size)).toUpperCase()}`;
    case "freeze":
      return `YOUR BEST PROPERTY FREEZES, ${long(state, penalty, size)}S`;
    case "gag":
      return `THEY TAKE YOUR PHONE, ${long(state, penalty, size)}S`;
    case "court":
      return `HALF PAY, ${long(state, penalty, size)}S IN COURT`;
    case "base":
      return `THE BASE TURNS, ${long(state, penalty, size)}S`;
  }
}

/** Stamped on the case when it lands. */
export const LANDED: Readonly<Record<Penalty, string>> = {
  judgment: "PAY UP",
  freeze: "FROZEN",
  gag: "GAGGED",
  court: "IN COURT",
  base: "BOOED",
};

export function meterTip(state: GameState): Tip {
  const { heat: now } = heat.of(state);
  const grifts = factor(love(state, "grifts"));
  const posts = factor(love(state, "posts"));
  return {
    title: `HEAT ${Math.floor(now)} OF ${FULL}`,
    body: `The more trouble you are in, the more the base pays: grifts ${grifts}, posts ${posts}. Respectable people leave: properties ${factor(shunned(state))}. At ${FULL} something real lands on you.`,
  };
}

export function shoutTip(state: GameState): Tip {
  const { rest, trial } = heat.of(state);
  const wait =
    rest > 0 && !trial ? ` Nobody will listen for another ${seconds(rest)} seconds.` : "";
  const goal = trial ? ` Get Heat under ${SAFE} and the case goes away.` : "";
  return {
    title: "FAKE NEWS",
    body: `Press it as fast as you can for ${SHOUT.seconds} seconds. Each one takes off ${shoutPower(state).toFixed(1)} Heat, and less every time you do this.${goal}${wait} Key: X.`,
  };
}

export const lawyersTip = (state: GameState): Tip => {
  const { trial, pending } = heat.of(state);
  return {
    title: "PAY THE LAWYERS",
    body: `${trial || pending ? "Settles the case, and takes" : "Takes"} ${LAWYERS.cools} off your Heat. They charge more every time, until the next era. Key: K.`,
  };
};

export function delayTip(state: GameState): Tip {
  const { trial } = heat.of(state);
  return {
    title: "DELAY, DELAY, DELAY",
    body:
      trial && trial.delays >= DELAY.most
        ? "The judge has heard that one already."
        : `Comes back in ${DELAY.seconds} seconds and hits X${DELAY.grows} as hard. The base goes on paying full price until then.`,
  };
}

export const immunityTip = (): Tip => ({
  title: "ABSOLUTE IMMUNITY",
  body: `${dossier("immunity").fact.text} Every penalty is ${Math.round((1 - IMMUNITY.spares) * 100)}% smaller.`,
});

export interface Tag {
  id: string;
  text: string;
  colour: number;
  tip: Tip;
}

const RED = 0xa8_12_1e;
const ICE = 0x2a_6a_a8;
const AMBER = 0x9a_5a_0a;
const GREY = 0x4a_3a_46;

/** Everything that is happening to him because of all this. */
export function tags(state: GameState): ReadonlyArray<Tag> {
  const { owed, frozenFor, court, sulk, pending } = heat.of(state);
  const frozen = frozenProperty(state);
  const list: Array<Tag> = [];
  if (pending) {
    list.push({
      id: "pending",
      text: `DELAYED ${seconds(pending.seconds)}`,
      colour: AMBER,
      tip: {
        title: dossier(pending.id).name,
        body: `It comes back in ${seconds(pending.seconds)} seconds, and hits X${pending.size.toFixed(1)} as hard. The lawyers can still settle it.`,
      },
    });
  }
  if (owed > 0) {
    list.push({
      id: "owed",
      text: "YOU OWE",
      colour: RED,
      tip: {
        title: "THE JUDGMENT",
        body: `You still owe ${shortMoney(owed)}. Half of everything that comes in goes to them until it is paid.`,
      },
    });
  }
  if (frozen) {
    list.push({
      id: "frozen",
      text: `FROZEN ${seconds(frozenFor)}`,
      colour: ICE,
      tip: {
        title: `${propertyName(frozen)}: FROZEN`,
        body: `It earns nothing for another ${seconds(frozenFor)} seconds. It was your best one.`,
      },
    });
  }
  if (court > 0) {
    list.push({
      id: "court",
      text: `IN COURT ${seconds(court)}`,
      colour: GREY,
      tip: {
        title: "YOU HAVE TO BE THERE",
        body: `Everything pays half for another ${seconds(court)} seconds. You may close your eyes.`,
      },
    });
  }
  if (sulk > 0) {
    list.push({
      id: "sulk",
      text: `BASE LEFT ${seconds(sulk)}`,
      colour: RED,
      tip: {
        title: "EVEN THE BASE",
        body: `Grifts and posts pay half for another ${seconds(sulk)} seconds. This is the one they ask about.`,
      },
    });
  }
  return list;
}
