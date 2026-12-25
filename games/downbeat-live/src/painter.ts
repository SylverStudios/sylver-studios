import { Container, Sprite, Texture } from "pixi.js";

export interface Look {
  scale?: number;
  alpha?: number;
  tint?: number;
}

/** Immediate-mode drawing over a pool of sprites, so the overlay stays one cheap batch. */
export class Painter {
  readonly view = new Container();
  /** Device pixels per unit. Moving things stop on whole device pixels. */
  grid = 1;
  #used = 0;
  readonly #pool: Array<Sprite> = [];

  begin() {
    this.#used = 0;
  }

  end() {
    for (let i = this.#used; i < this.#pool.length; i++) {
      this.#pool[i].visible = false;
    }
  }

  #next(texture: Texture) {
    let sprite = this.#pool[this.#used];
    if (!sprite) {
      sprite = new Sprite();
      this.#pool.push(sprite);
      this.view.addChild(sprite);
    }
    this.#used++;
    sprite.visible = true;
    sprite.texture = texture;
    return sprite;
  }

  #snap(value: number) {
    return Math.round(value * this.grid) / this.grid;
  }

  rect(x: number, y: number, w: number, h: number, tint: number, alpha = 1) {
    if (w <= 0 || h <= 0 || alpha <= 0) {
      return;
    }
    const sprite = this.#next(Texture.WHITE);
    const left = this.#snap(x);
    const top = this.#snap(y);
    sprite.position.set(left, top);
    sprite.scale.set(
      (this.#snap(x + w) - left) / Texture.WHITE.width,
      (this.#snap(y + h) - top) / Texture.WHITE.height,
    );
    sprite.tint = tint;
    sprite.alpha = alpha;
  }

  /** Hollow box, one unit thick. */
  frame(x: number, y: number, w: number, h: number, tint: number, alpha = 1) {
    this.rect(x + 1, y, w - 2, 1, tint, alpha);
    this.rect(x + 1, y + h - 1, w - 2, 1, tint, alpha);
    this.rect(x, y + 1, 1, h - 2, tint, alpha);
    this.rect(x + w - 1, y + 1, 1, h - 2, tint, alpha);
  }

  /** Centred on x, y. */
  image(
    texture: Texture,
    x: number,
    y: number,
    { scale = 1, alpha = 1, tint = 0xff_ff_ff }: Look = {},
  ) {
    if (alpha <= 0) {
      return;
    }
    const sprite = this.#next(texture);
    sprite.position.set(
      this.#snap(x - (texture.width * scale) / 2),
      this.#snap(y - (texture.height * scale) / 2),
    );
    sprite.scale.set(scale);
    sprite.tint = tint;
    sprite.alpha = alpha;
  }
}
