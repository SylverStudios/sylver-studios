import { PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { MakeView } from "../../stage/stage.ts";
import { gallery } from "./gallery.ts";
import { ACHIEVEMENTS } from "./list.ts";
import { announced, date, earnedCount } from "./model.ts";
import { achievements } from "./slot.ts";
import { Toast } from "./toast.ts";
import type { Notice } from "./toast.ts";

/** Lets the thing that earned it have its own moment first. */
const PATIENCE_MS = 900;
const STAY_MS = { alone: 4200, queued: 2600 };
/** After this many in a row, the rest share one. */
const ONE_BY_ONE = 2;
const DOCK_BUTTON = 2;

const view: MakeView = (stage) => {
  const { scene } = stage;
  const wall = gallery(stage);
  stage.overlays.fill("achievements", wall.page);
  let last: string | null = null;
  const toast = new Toast(stage, () => {
    if (!stage.tips.enabled) {
      return;
    }
    if (last) {
      wall.choose(last);
    }
    stage.overlays.show("achievements");
  });
  const dot = scene.add
    .rectangle(0, 0, 5, 5, PALETTE.red)
    .setStrokeStyle(1, PALETTE.ink)
    .setDepth(DEPTH.hud + 1);
  let button = { x: 0, y: 0, width: 0, height: 0 };
  let waited = 0;
  let row = 0;

  /** The next thing to say, and what the game is like once it has been said. */
  function next(): Notice | null {
    const { fresh, backdated } = achievements.of(stage.state);
    const total = ACHIEVEMENTS.length;
    if (backdated > 0) {
      stage.act((state) => achievements.put(state, { backdated: 0 }));
      last = null;
      return {
        flag: "BACKDATED",
        icon: ACHIEVEMENTS.findIndex(({ id }) => id === "in-the-mail"),
        name: `${backdated} ${backdated === 1 ? "honor" : "honors"} for past work`,
        count: `${earnedCount(stage.state)} OF ${total}`,
      };
    }
    const id = fresh[0];
    if (id === undefined) {
      return null;
    }
    const together = row >= ONE_BY_ONE && fresh.length > 1;
    const said = together ? fresh : [id];
    last = said.at(-1)!;
    const icon = ACHIEVEMENTS.findIndex((each) => each.id === last);
    stage.act((state) => announced(state, said));
    return {
      flag: together ? "ACHIEVEMENTS" : "ACHIEVEMENT",
      icon,
      name: together ? `And ${said.length} more` : ACHIEVEMENTS[icon]!.name,
      count: `${earnedCount(stage.state) - (fresh.length - said.length)} OF ${total}`,
    };
  }

  stage.tips.add({
    bounds: () => button,
    tip: () => ({
      title: "Achievements",
      body: `${earnedCount(stage.state)} of ${ACHIEVEMENTS.length}. They pay nothing. He would say otherwise.`,
    }),
    mouseOnly: true,
  });

  return {
    place({ ticker, dock }) {
      toast.place(ticker);
      button = { x: dock.x + DOCK_BUTTON * 20, y: dock.y, width: 18, height: dock.height };
      dot.setPosition(button.x + 15, button.y + 3);
    },
    update(deltaMs) {
      stage.act((state) => date(state, Date.now()));
      const { fresh, unread, backdated } = achievements.of(stage.state);
      dot.setVisible(unread.length > 0);
      // Labels explain themselves only while nothing covers the game, so they know when to wait.
      if (!stage.tips.enabled) {
        return;
      }
      toast.update(deltaMs);
      if (toast.open) {
        return;
      }
      if (fresh.length === 0 && backdated === 0) {
        waited = 0;
        row = 0;
        return;
      }
      waited += deltaMs;
      if (row === 0 && waited < PATIENCE_MS) {
        return;
      }
      const notice = next();
      if (notice) {
        row += 1;
        const more = achievements.of(stage.state).fresh.length > 0;
        toast.show(notice, more ? STAY_MS.queued : STAY_MS.alone);
        stage.audio.play("achievements/unlock", 0.6);
      }
    },
  };
};

export default view;
