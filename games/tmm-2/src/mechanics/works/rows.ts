import type { AudioDirector } from "../../audio/director.ts";
import { SHOP_KEYS } from "../../content/keys.ts";
import { around } from "../../economy/cronies.ts";
import { canAfford, isHere } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { shortMoney, tightMoney } from "../../economy/format.ts";
import type { Session } from "../../session.ts";
import type { ButtonFace } from "../../ui/button.ts";
import type { Row, Shop } from "../../ui/shop.ts";
import { learnToHold } from "../reading/model.ts";
import { stakeIn, works } from "./model.ts";
import { rowsOf, take } from "./offers.ts";
import type { Mystery, Offer } from "./offers.ts";
import { inShop } from "./pictures.ts";
import { spokenOn } from "./spoken.ts";
import { groupsOf } from "./things.ts";
import type { Group } from "./things.ts";
import { upgradeFor } from "./upgrades.ts";
import {
  adds,
  addsBriefly,
  moreTip,
  mysteryTip,
  offers,
  offersBriefly,
  priceBriefly,
  shopTip,
} from "./words.ts";

/** Gives nothing away but the shape of it, in lines as long as those of any other row. */
function covert({ thing }: Mystery): ButtonFace {
  return {
    id: `mystery/${thing.id}`,
    title: "??????? ????",
    price: "???? ???????",
    detail: "?????????",
    brief: { price: "?????", detail: "??????" },
    mystery: true,
    progress: 0,
    ready: false,
    frame: 0,
    picture: inShop(thing.art),
  };
}

/** Whether somebody turns up with it who is not here yet. */
const brings = (state: GameState, thing: string): boolean =>
  around(state.era).some((each) => each.comes?.[state.era] === thing && !isHere(state, each));

function printed(state: GameState, offer: Offer): ButtonFace {
  const { id, thing, how, price } = offer;
  const fresh = how === "new";
  const { name: upgrade = "", needs = 0 } = upgradeFor(thing.id) ?? {};
  const stake = stakeIn(state, thing);
  const starred = works.of(state).upgraded.includes(thing.id);
  return {
    id,
    title: how === "upgrade" ? upgrade : thing.name,
    price: shortMoney(price),
    detail: fresh ? offers(state, thing) : adds(offer),
    brief: {
      price: priceBriefly(price),
      exact: tightMoney(price),
      detail: fresh ? offersBriefly(state, thing) : addsBriefly(offer),
    },
    golden: how === "upgrade",
    ...(fresh
      ? { fresh, brings: brings(state, thing.id) }
      : {
          owned: stake,
          starred,
          ...(needs > 0 && !starred && { steps: { done: Math.min(stake, needs), of: needs } }),
        }),
    progress: Math.max(0, state.cash / price),
    ready: canAfford(state, price),
    frame: 0,
    picture: inShop(thing.art),
  };
}

/** What is on a tab, from the top, and what of it he can pay for. */
const lines = new WeakMap<ReadonlyArray<Offer | Mystery>, ReadonlyArray<Row>>();
export function linesOf(state: GameState, group: Group): ReadonlyArray<Row> {
  const rows = rowsOf(state, group);
  const known = lines.get(rows);
  if (known) {
    return known;
  }
  const found = rows.map((row) => ({
    // A golden upgrade has the row of its thing, so it is the same row.
    id: row.thing.id,
    ready: row.how !== "mystery" && canAfford(state, row.price),
  }));
  lines.set(rows, found);
  return found;
}

/** As many buttons as there can be rows in sight, on any screen. */
const BUTTONS = 14;

/** Puts everything he can buy on the shelves. */
export function stock(shop: Shop, session: Session, audio: AudioDirector): void {
  const purchase = (offer: Offer | Mystery | undefined): boolean => {
    if (!offer || offer.how === "mystery" || !session.act((state) => take(state, offer))) {
      return false;
    }
    audio.play("buy-property", 0.6);
    if (offer.how === "upgrade") {
      audio.play("mint-upgrade", 0.6);
      audio.speak("golden");
    }
    if (offer.how === "new") {
      audio.play("whoosh", 0.35);
      const line = spokenOn(`thing/${offer.thing.id}`);
      if (line) {
        audio.speak(line);
      }
    }
    return true;
  };

  for (let i = 0; i < BUTTONS; i++) {
    const key = SHOP_KEYS[i];
    const next = (): Offer | Mystery | undefined => {
      const { state } = session;
      const group = groupsOf(state.era)[shop.tab];
      return group && rowsOf(state, group)[shop.first + i];
    };
    shop.add({
      icon: "seal",
      smallIcon: "seal",
      ...(key && { key }),
      buy: () => purchase(next()),
      face: (state) => {
        const offer = next();
        return !offer ? null : offer.how === "mystery" ? covert(offer) : printed(state, offer);
      },
      tips: {
        story: () => void session.note(learnToHold),
        detail: () => {
          const offer = next();
          const { state } = session;
          return !offer
            ? { title: "", body: "" }
            : offer.how === "mystery"
              ? mysteryTip(state)
              : offer.how === "new"
                ? shopTip(state, offer.thing, offer.back)
                : moreTip(state, offer);
        },
      },
    });
  }
}
