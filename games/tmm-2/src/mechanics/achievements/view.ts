import { PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import { dockButton } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { gallery } from "./gallery.ts";
import { ACHIEVEMENTS } from "./list.ts";
import { date, earnedCount } from "./model.ts";
import { achievements } from "./slot.ts";

const DOCK_BUTTON = 2;

const view: MakeView = (stage) => {
  const { scene } = stage;
  stage.overlays.fill("achievements", gallery(stage));
  const dot = scene.add
    .rectangle(0, 0, 5, 5, PALETTE.red)
    .setStrokeStyle(1, PALETTE.ink)
    .setDepth(DEPTH.hud + 1);
  let button = { x: 0, y: 0, width: 0, height: 0 };

  stage.tips.add({
    bounds: () => button,
    tip: () => ({
      title: "Achievements",
      body: `${earnedCount(stage.state)} of ${ACHIEVEMENTS.length}. They pay nothing. You would say otherwise.`,
    }),
    press: true,
  });

  return {
    place({ dock }) {
      button = dockButton(dock, DOCK_BUTTON);
      dot.setPosition(button.x + 15, button.y + 3);
    },
    update() {
      stage.note((state) => date(state, Date.now()));
      dot.setVisible(achievements.of(stage.state).unread.length > 0);
    },
  };
};

export default view;
