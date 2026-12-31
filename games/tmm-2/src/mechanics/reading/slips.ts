import { tightMoney } from "../../economy/format.ts";
import { fightWith, judgeOf, tributeOf } from "../second-term/facts.ts";
import { factsOf } from "../visitors/visitors.ts";
import { thingOf } from "../works/things.ts";
import { upgradeFor } from "../works/upgrades.ts";
import { gave } from "../works/words.ts";
import { RECEIPT_KINDS } from "./moment-kinds.ts";
import type { Item } from "./readings.ts";

/** What is printed on one receipt. */
export interface Slip {
  name: string;
  /** What it is, and what is worth knowing about it. */
  text: string;
  /** In capitals under that: what came of it. */
  sum: string;
}

/** Null for whatever has no receipt. */
export function slipOf({ id, paid }: Item): Slip | null {
  const [name = "", which = ""] = id.split("/");
  const kind = RECEIPT_KINDS.find((each) => each === name);
  switch (kind) {
    case "thing": {
      const thing = thingOf(which);
      return { name: thing.name, text: thing.text, sum: "" };
    }
    case "golden": {
      const golden = upgradeFor(which)!;
      return { name: golden.name, text: golden.text, sum: "" };
    }
    case "clipping": {
      const facts = factsOf(which);
      return { name: facts.name, text: facts.fact, sum: "" };
    }
    case "tribute": {
      const gift = tributeOf(which);
      const sum = paid > 0 ? `+${tightMoney(paid)}` : gave(gift);
      return { name: gift.name, text: gift.line, sum };
    }
    case "fight": {
      const fight = fightWith(which)!;
      return { name: fight.name, text: fight.line, sum: "" };
    }
    case "ruled": {
      const { what, text, end } = judgeOf(which)!;
      const name = `${what[0]!.toUpperCase()}${what.slice(1)} pays again`;
      return { name, text, sum: end };
    }
    case undefined:
      return null;
  }
}
