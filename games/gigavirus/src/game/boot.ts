import Phaser from "phaser";
import { BootScene } from "./scenes/BootScene.ts";
import { BuildScene } from "./scenes/BuildScene.ts";
import { CodexScene } from "./scenes/CodexScene.ts";
import { Colony3Scene } from "./scenes/Colony3Scene.ts";
import { DraftScene } from "./scenes/DraftScene.ts";
import { GeneBankScene } from "./scenes/GeneBankScene.ts";
import { HudScene } from "./scenes/HudScene.ts";
import { PauseScene } from "./scenes/PauseScene.ts";
import { PlayScene } from "./scenes/PlayScene.ts";
import { PreloadScene } from "./scenes/PreloadScene.ts";
import { SettingsScene } from "./scenes/SettingsScene.ts";
import { StrainsScene } from "./scenes/StrainsScene.ts";
import { SummaryScene } from "./scenes/SummaryScene.ts";
import { TitleScene } from "./scenes/TitleScene.ts";
import { TransitionScene } from "./scenes/TransitionScene.ts";
import { PLAYTEST, pageSearch } from "./playtest.ts";
import { applyAudioSettings, services } from "./services.ts";
import { telemetry } from "./telemetry/index.ts";
import { parseDishPressure, setDishPressure } from "../sim/dishPressure.ts";

declare global {
  interface Window {
    __gigavirus?: Phaser.Game;
  }
}

export function bootGame(): void {
  document.title = "Gigavirus";
  if (PLAYTEST) {
    setDishPressure(parseDishPressure(new URLSearchParams(pageSearch()).get("pressure") ?? ""));
  }
  const layout = services.layout;
  layout.update();
  services.audio.install();
  applyAudioSettings();

  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: "game",
    backgroundColor: "#020809",
    disableContextMenu: true,
    render: {
      smoothPixelArt: true,
      antialias: true,
      powerPreference: "high-performance",
    },
    scale: {
      mode: Phaser.Scale.NONE,
      width: layout.w,
      height: layout.h,
      zoom: 1 / layout.dpr,
    },
    input: {
      activePointers: 4,
    },
    scene: [
      BootScene,
      PreloadScene,
      TitleScene,
      PlayScene,
      HudScene,
      DraftScene,
      PauseScene,
      BuildScene,
      SummaryScene,
      SettingsScene,
      GeneBankScene,
      StrainsScene,
      CodexScene,
      TransitionScene,
      ...(PLAYTEST ? [Colony3Scene] : []),
    ],
  });
  if (PLAYTEST && services.debug) {
    window.__gigavirus = game;
  }
  telemetry.startSession();
  telemetry.watchFrames(game);

  let pending = 0;
  const resize = () => {
    pending = 0;
    const prevW = layout.w;
    const prevH = layout.h;
    const prevDpr = layout.dpr;
    layout.update();
    if (prevW === layout.w && prevH === layout.h && prevDpr === layout.dpr) {
      return;
    }
    // At zoom 1 Phaser's resize leaves the old CSS size on the canvas; setZoom writes it, so it goes last.
    game.scale.resize(layout.w, layout.h);
    game.scale.setZoom(1 / layout.dpr);
  };
  const schedule = () => {
    if (pending) {
      window.cancelAnimationFrame(pending);
    }
    pending = window.requestAnimationFrame(resize);
  };
  window.addEventListener("resize", schedule);
  window.visualViewport?.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", () => window.setTimeout(schedule, 120));
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
}
