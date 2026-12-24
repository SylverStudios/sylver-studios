import { PALETTE } from "../../art/art.ts";
import { look } from "../../art/looks.ts";
import { reached } from "../../economy/eras.ts";
import { factor } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { MakeView } from "../../stage/stage.ts";
import { boundsOf } from "../../ui/tips.ts";
import { bankruptcy, bonusFor, canDeclare, declare } from "./model.ts";
import { Peel } from "./peel.ts";
import { petition } from "./petition.ts";
import { declareTip, greeting, stiffedTip } from "./words.ts";

/** As much of it as fits, longest first. */
const LABELS = ["DECLARE BANKRUPTCY", "BANKRUPTCY", "CH. 11"];

const view: MakeView = (stage) => {
  const { scene, audio, juice, overlays, tips } = stage;
  const plate = scene.add
    .rectangle(0, 0, 10, 10, PALETTE.velvet)
    .setStrokeStyle(1, PALETTE.gold)
    .setDepth(DEPTH.hud);
  const zone = scene.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true });
  const label = scene.add
    .bitmapText(0, 0, "label", "")
    .setOrigin(0.5)
    .setTint(PALETTE.gold)
    .setDepth(DEPTH.hud);
  let colours = look(stage.look).plate;
  let show: Peel | null = null;
  let offered = canDeclare(stage.state);

  overlays.fill(
    "petition",
    petition(stage, () => {
      overlays.close();
      stage.act(declare);
    }),
  );
  zone
    .on("pointerover", () => plate.setFillStyle(offered ? PALETTE.crimson : colours.fill))
    .on("pointerout", () => plate.setFillStyle(colours.fill))
    .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (offered && !overlays.open) {
        tips.tap(pointer, () => overlays.show("petition"));
      }
    });
  tips.add(
    {
      bounds: () => (offered ? boundsOf(label) : null),
      tip: () => declareTip(stage.state),
      press: true,
    },
    { bounds: () => (offered ? null : boundsOf(label)), tip: () => stiffedTip(stage.state) },
  );

  /** Before he can declare, the plate says what the last times were worth. */
  const write = (): void => {
    const { stiffed } = bankruptcy.of(stage.state);
    const bonus = factor(bonusFor(stiffed));
    const sayings = offered ? LABELS : stiffed > 0 ? [`${stiffed} STIFFED: ${bonus}`, bonus] : [""];
    for (const saying of sayings) {
      if (label.setText(saying).width <= plate.width - 6) {
        break;
      }
    }
    plate.setVisible(label.text !== "");
  };

  const begin = (): void => {
    audio.hush();
    audio.play("bankruptcy/stamp", 0.7);
    audio.duck(4000);
    audio.speak("bankruptcy/declared");
    juice.flash(0xff_ff_ff, 0.9, 400);
    show = new Peel(stage, () => stage.restart());
  };

  return {
    dress(id) {
      colours = look(id).plate;
      plate.setFillStyle(colours.fill).setStrokeStyle(1, colours.trim);
      label.setTint(colours.text);
    },
    place({ bankruptcy: spot }) {
      const { x, y, width, height } = spot;
      const middle = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
      plate.setPosition(middle.x, middle.y).setSize(width, height - 2);
      zone.setPosition(middle.x, middle.y).setSize(width, height);
      label.setPosition(middle.x, middle.y);
      write();
      show?.place();
    },
    update(deltaMs) {
      const { state } = stage;
      if (!offered && reached(state.era, "casinos")) {
        offered = true;
        write();
        juice.ring(plate.x, plate.y, 60);
        label.setScale(2);
        scene.tweens.add({ targets: label, scale: 1, duration: 500, ease: "Back.easeOut" });
      }
      if (!show && bankruptcy.of(state).filing) {
        begin();
      }
      show?.update(deltaMs);
    },
    covers: () => show !== null || bankruptcy.of(stage.state).filing !== null,
    greeting: () => greeting(stage.state),
    key(key, repeat) {
      if (show && !repeat && (key === " " || key === "enter")) {
        show.skip();
      }
      return show !== null;
    },
  };
};

export default view;
