import { dockButton } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { gallery } from "./gallery.ts";
import { ACHIEVEMENTS } from "./list.ts";
import { date, earnedCount } from "./model.ts";

const view: MakeView = (stage) => {
  gallery(stage);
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
      button = dockButton(dock, "achievements");
    },
    update() {
      stage.note((state) => date(state, Date.now()));
    },
  };
};

export default view;
