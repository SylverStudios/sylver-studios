import Phaser from "phaser";
import {
  ART_BASE,
  AUDIO_BASE,
  fetchManifest,
  parseArtManifest,
  parseAudioManifest,
} from "../assets/manifest.ts";
import { createProceduralTextures } from "../assets/procedural.ts";
import { services } from "../services.ts";
import { loadFonts, registerBitmapFonts } from "../ui/font.ts";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  create(): void {
    void this.boot();
  }

  private async boot(): Promise<void> {
    const [, art, audio] = await Promise.all([
      loadFonts(),
      fetchManifest(`${ART_BASE}manifest.json`, parseArtManifest),
      fetchManifest(`${AUDIO_BASE}manifest.json`, parseAudioManifest),
    ]);
    services.art.entries = art;
    services.audio.setEntries(audio);
    registerBitmapFonts(this);
    createProceduralTextures(this);
    const logo = art.find((e) => e.key === "ui.logo");
    if (logo) {
      this.load.image(logo.key, ART_BASE + logo.file);
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    this.scene.start("Preload");
  }
}
