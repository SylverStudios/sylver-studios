import type Phaser from "phaser";
import { drawPlaceholder } from "../../assets/placeholders/index.ts";
import { ART_BASE } from "./manifest.ts";
import type { ArtEntry } from "./manifest.ts";
import { buildOutline } from "./outline.ts";
import { framedOutline, requiredArtKeys, wantsOutline } from "./keys.ts";

export interface ArtInfo {
  key: string;
  tex: string;
  frames: number;
  fps: number;
  loop: boolean;
  fw: number;
  fh: number;
  bodyRadius: number;
  anim: string;
  outline: string;
  outlinePad: number;
  outlineRadius: number;
  outlineRadii: Array<number>;
  placeholder: boolean;
  originX: number;
  originY: number;
  slice: [number, number, number, number];
}

function isDomSource(
  src: HTMLCanvasElement | HTMLImageElement | Phaser.GameObjects.RenderTexture,
): src is HTMLCanvasElement | HTMLImageElement {
  return "tagName" in src;
}

function defaultSlice(w: number, h: number): [number, number, number, number] {
  const c = Math.max(2, Math.floor(Math.min(w, h) / 3));
  return [c, c, c, c];
}

export class ArtRegistry {
  private readonly infos = new Map<string, ArtInfo>();
  entries: Array<ArtEntry> = [];

  queue(loader: Phaser.Loader.LoaderPlugin): void {
    for (const e of this.entries) {
      if (loader.scene.textures.exists(e.key)) {
        continue;
      }
      const url = ART_BASE + e.file;
      if (e.type === "sheet" && e.frameWidth > 0 && e.frameHeight > 0) {
        loader.spritesheet(e.key, url, { frameWidth: e.frameWidth, frameHeight: e.frameHeight });
      } else {
        loader.image(e.key, url);
      }
    }
  }

  finalize(scene: Phaser.Scene): void {
    const textures = scene.textures;
    const keys = new Set([...requiredArtKeys(), ...this.entries.map((e) => e.key)]);
    for (const key of keys) {
      const entry = this.entries.find((e) => e.key === key);
      if (entry && textures.exists(key) && this.validLoaded(textures.get(key))) {
        this.registerLoaded(scene, entry);
      } else {
        this.registerPlaceholder(scene, key);
      }
    }
  }

  private validLoaded(tex: Phaser.Textures.Texture): boolean {
    const src = tex.getSourceImage();
    return src.width > 1 && src.height > 1;
  }

  private registerLoaded(scene: Phaser.Scene, e: ArtEntry): void {
    const tex = scene.textures.get(e.key);
    const src = tex.getSourceImage();
    if (!isDomSource(src)) {
      return;
    }
    const fw = e.type === "sheet" && e.frameWidth > 0 ? e.frameWidth : src.width;
    const fh = e.type === "sheet" && e.frameHeight > 0 ? e.frameHeight : src.height;
    const frames =
      e.type === "sheet" ? Math.max(1, Math.min(e.frames, Math.floor(src.width / fw))) : 1;
    if (e.type !== "sheet") {
      tex.add(0, 0, 0, 0, fw, fh);
    }
    this.finishInfo(scene, {
      key: e.key,
      tex: e.key,
      frames,
      fps: e.fps,
      loop: e.loop,
      fw,
      fh,
      bodyRadius: e.bodyRadius > 0 ? e.bodyRadius : Math.min(fw, fh) * 0.375,
      placeholder: false,
      originX: (e.originX ?? fw / 2) / fw,
      originY: (e.originY ?? fh / 2) / fh,
      slice: e.slice ?? defaultSlice(fw, fh),
      source: src,
    });
  }

  private registerPlaceholder(scene: Phaser.Scene, key: string): void {
    const art = drawPlaceholder(key);
    if (!art) {
      return;
    }
    const texKey = key;
    if (scene.textures.exists(texKey)) {
      scene.textures.remove(texKey);
    }
    const tex = scene.textures.addCanvas(texKey, art.canvas);
    if (!tex) {
      return;
    }
    for (let i = 0; i < art.frames; i++) {
      tex.add(i, 0, i * art.frameWidth, 0, art.frameWidth, art.frameHeight);
    }
    this.finishInfo(scene, {
      key,
      tex: texKey,
      frames: art.frames,
      fps: art.fps,
      loop: art.loop,
      fw: art.frameWidth,
      fh: art.frameHeight,
      bodyRadius:
        art.bodyRadius > 0 ? art.bodyRadius : Math.min(art.frameWidth, art.frameHeight) * 0.375,
      placeholder: true,
      originX: 0.5,
      originY: 0.5,
      slice: defaultSlice(art.frameWidth, art.frameHeight),
      source: art.canvas,
    });
  }

  private finishInfo(
    scene: Phaser.Scene,
    base: Omit<ArtInfo, "anim" | "outline" | "outlinePad" | "outlineRadius" | "outlineRadii"> & {
      source: CanvasImageSource;
    },
  ): void {
    const { source, ...rest } = base;
    const info: ArtInfo = {
      ...rest,
      anim: "",
      outline: "",
      outlinePad: 0,
      outlineRadius: 0,
      outlineRadii: [],
    };
    if (info.frames > 1 && info.fps > 0) {
      const animKey = `${info.key}@anim`;
      if (!scene.anims.exists(animKey)) {
        scene.anims.create({
          key: animKey,
          frames: scene.anims.generateFrameNumbers(info.tex, { start: 0, end: info.frames - 1 }),
          frameRate: info.fps,
          repeat: info.loop ? -1 : 0,
        });
      }
      info.anim = animKey;
    }
    if (wantsOutline(info.key)) {
      const framed = framedOutline(info.key);
      const ol = buildOutline(source, info.fw, info.fh, info.frames, framed);
      const olKey = `${info.key}@ol`;
      if (scene.textures.exists(olKey)) {
        scene.textures.remove(olKey);
      }
      const tex = scene.textures.addCanvas(olKey, ol.canvas);
      if (framed && tex) {
        const w = info.fw + ol.pad * 2;
        for (let i = 0; i < info.frames; i++) {
          tex.add(i, 0, i * w, 0, w, info.fh + ol.pad * 2);
        }
      }
      info.outline = olKey;
      info.outlinePad = ol.pad;
      info.outlineRadius = ol.radius;
      info.outlineRadii = ol.radii;
    }
    this.infos.set(info.key, info);
  }

  get(key: string): ArtInfo {
    const info = this.infos.get(key) ?? this.infos.get("icon.mut.unknown");
    if (!info) {
      throw new Error(`Missing art ${key}`);
    }
    return info;
  }

  has(key: string): boolean {
    return this.infos.has(key);
  }

  placeholderCount(): number {
    let n = 0;
    for (const info of this.infos.values()) {
      if (info.placeholder) {
        n++;
      }
    }
    return n;
  }
}
