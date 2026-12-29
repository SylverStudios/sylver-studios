import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { SettingsStore, SwitchKey, VolumeKey } from "../settings.ts";
import { RELEASE } from "../release.ts";
import type { Page } from "./overlays.ts";

const VOLUMES: ReadonlyArray<{ key: VolumeKey; label: string }> = [
  { key: "music", label: "MUSIC" },
  { key: "effects", label: "EFFECTS" },
  { key: "voice", label: "YOUR VOICE" },
];
const SWITCHES: ReadonlyArray<{ key: SwitchKey; label: string }> = [
  { key: "shake", label: "SCREEN SHAKE" },
  { key: "reducedMotion", label: "LESS MOTION" },
];
const ROW = 26;
const KNOB = 9;
/** Between two buttons. */
const GAP = 8;
/** Three buttons fit side by side in a page this wide. */
const ONE_ROW = 350;
/** The least a finger can be asked to hit, in pixels of the screen. */
const FINGER = 44;

/** Volumes, comfort, and the save's way in and out. */
export function settingsPage(
  scene: Phaser.Scene,
  audio: AudioDirector,
  settings: SettingsStore,
  openSave: () => void,
  startOver: () => void,
  /** Left out where there is no keyboard to speak of. */
  openKeys: (() => void) | null,
  /** Left out unless the game is an alpha. */
  switchEras: (() => void) | null,
): Page {
  return (card, area) => {
    const label = (x: number, y: number, text: string) => {
      const words = scene.add.bitmapText(x, y, "label", text).setOrigin(0, 0.5);
      card.add(words);
      return words;
    };
    const track = { x: area.x + 74, width: area.width - 74 - 34 };

    const slider = ({ key, label: name }: (typeof VOLUMES)[number], y: number): void => {
      label(area.x, y, name);
      const groove = scene.add
        .rectangle(track.x, y, track.width, 5, PALETTE.ink)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, PALETTE.goldDark);
      const fill = scene.add.rectangle(track.x, y, 1, 3, PALETTE.gold).setOrigin(0, 0.5);
      const knob = scene.add.rectangle(0, y, KNOB, 15, PALETTE.gold).setStrokeStyle(1, PALETTE.ink);
      const zone = scene.add
        .zone(track.x - 8, y - ROW / 2, track.width + 16, ROW)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true, draggable: true });
      card.add([groove, fill, knob, zone]);
      const amount = label(track.x + track.width + 10, y, "");
      const draw = (): void => {
        const value = settings.now[key];
        fill.width = track.width * value;
        knob.setX(track.x + track.width * value);
        amount.setText(`${Math.round(value * 100)}`);
      };
      const slide = (pointer: Phaser.Input.Pointer): void => {
        const along = (pointer.worldX - card.x - track.x) / track.width;
        settings.set({ [key]: Math.round(Math.min(1, Math.max(0, along)) * 20) / 20 });
        draw();
      };
      zone.on("pointerdown", slide).on("drag", slide);
      zone.on("pointerup", () => {
        if (key === "voice") {
          audio.hush();
          audio.speak("sound-check");
        } else if (key === "effects") {
          audio.play("jackpot", 0.5);
        }
      });
      draw();
    };

    const flip = ({ key, label: name }: (typeof SWITCHES)[number], y: number): void => {
      label(area.x, y, name);
      const plate = scene.add
        .rectangle(area.x + area.width - 22, y, 44, 17)
        .setStrokeStyle(1, PALETTE.ink);
      const word = scene.add.bitmapText(plate.x, y, "label", "").setOrigin(0.5);
      const zone = scene.add
        .zone(area.x, y - ROW / 2, area.width, ROW)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true });
      const draw = (): void => {
        plate.setFillStyle(settings.now[key] ? PALETTE.forest : PALETTE.ink);
        word.setText(settings.now[key] ? "ON" : "OFF");
      };
      zone.on("pointerdown", () => {
        settings.flip(key);
        audio.play("ui-press", 0.5);
        draw();
      });
      card.add([plate, word, zone]);
      draw();
    };

    VOLUMES.forEach((volume, i) => slider(volume, area.y + 12 + i * ROW));
    SWITCHES.forEach((entry, i) => flip(entry, area.y + 18 + (VOLUMES.length + i) * ROW));
    let y = area.y + 30 + (VOLUMES.length + SWITCHES.length) * ROW;
    let x = area.x;
    const tall = openKeys ? 24 : Math.max(24, Math.ceil(FINGER / scene.scale.zoom));
    const button = (wide: number, words: string, press: () => void, quiet = false): void => {
      const plate = scene.add
        .rectangle(x, y, wide, 24, quiet ? PALETTE.ink : PALETTE.gold)
        .setOrigin(0, 0.5)
        .setStrokeStyle(1, quiet ? PALETTE.goldDark : PALETTE.ink);
      const zone = scene.add
        .zone(x, y - 12, wide, tall)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
        .on("pointerup", press);
      const name = scene.add
        .bitmapText(Math.round(x + wide / 2), y, quiet ? "label" : "label-plain", words)
        .setOrigin(0.5);
      card.add([plate, zone, quiet ? name : name.setTint(PALETTE.brown)]);
      x += wide + GAP;
    };
    const oneRow = openKeys !== null && area.width >= ONE_ROW;
    const side = oneRow ? 100 : 84;
    button(side, "START OVER", startOver, true);
    button(area.width - (side + GAP) * (oneRow ? 2 : 1), "EXPORT OR IMPORT SAVE", openSave);
    if (openKeys) {
      if (!oneRow) {
        x = area.x;
        y += 24 + GAP;
      }
      button(oneRow ? side : area.width, "KEYBOARD (?)", openKeys);
    } else {
      label(0, y + 26, "HOLD A BUTTON TO SEE WHAT IT DOES").setOrigin(0.5);
    }
    const foot = area.y + area.height - 14;
    label(area.x, foot, RELEASE).setTint(PALETTE.dim);
    if (PLAYTEST && switchEras) {
      const x = area.x + area.width;
      const words = scene.add
        .bitmapText(x - 8, foot, "label", "PLAYTEST: SWITCH ERAS")
        .setOrigin(1, 0.5);
      const plate = scene.add
        .rectangle(x, foot, words.width + 16, 24, PALETTE.crimson)
        .setOrigin(1, 0.5)
        .setStrokeStyle(1, PALETTE.gold);
      const zone = scene.add
        .zone(x, foot + 14, plate.width, Math.ceil(FINGER / scene.scale.zoom))
        .setOrigin(1)
        .setInteractive({ useHandCursor: true })
        .on("pointerup", switchEras);
      card.add([plate, words, zone]);
    }
  };
}
