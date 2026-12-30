import type { AudioDirector } from "../../audio/director.ts";
import { SHOP_KEYS } from "../../content/keys.ts";
import { canAfford } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { shortMoney, tightMoney } from "../../economy/format.ts";
import type { Session } from "../../session.ts";
import type { ButtonFace, ShopButton } from "../../ui/button.ts";
import type { ListId, Shop } from "../../ui/shop.ts";
import { learnToHold } from "../reading/model.ts";
import { stakeIn } from "./model.ts";
import { buildRows, moreOffers, newOffers, take } from "./offers.ts";
import type { Mystery, Offer } from "./offers.ts";
import { inShop } from "./pictures.ts";
import { spokenOn } from "./spoken.ts";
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

function printed(state: GameState, offer: Offer): ButtonFace {
  const { id, thing, how, price } = offer;
  const fresh = how === "new";
  const { name: upgrade = "", needs = 0 } = upgradeFor(thing.id) ?? {};
  const stake = stakeIn(state, thing);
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
    ...(!fresh && {
      owned: stake,
      ...(needs > 0 && { steps: { done: Math.min(stake, needs), of: needs } }),
    }),
    progress: Math.max(0, state.cash / price),
    ready: canAfford(state, price),
    frame: 0,
    picture: inShop(thing.art),
  };
}

/** Puts everything he can buy on the shelves, and says which buttons are for what is new and for what he has. */
export function stock(
  shop: Shop,
  session: Session,
  audio: AudioDirector,
): Record<ListId, ReadonlyArray<ShopButton>> {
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

  /** Puts a button in a list for each of the first things in it. */
  const sell = (list: ListId): ReadonlyArray<ShopButton> => {
    return SHOP_KEYS[list].map((key, i) => {
      const next = (): Offer | Mystery | undefined => {
        const { state } = session;
        return list === "more"
          ? moreOffers(state)[shop.first + i]
          : list === "build"
            ? buildRows(state)[i]
            : newOffers(state, list)[i];
      };
      return shop.add({
        list,
        order: 1 + i,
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
    });
  };

  return { build: sell("build"), more: sell("more"), once: sell("once") };
}
