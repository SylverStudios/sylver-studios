export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function uiUnit(w: number, h: number): number {
  return Math.max(2, Math.round(Math.min(w, h) / 230));
}

export class Layout {
  dpr = 1;
  cssW = 1;
  cssH = 1;
  w = 1;
  h = 1;
  ui = 4;
  safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  touch = false;
  private unit: number | null = null;

  update(): void {
    const vv = window.visualViewport;
    this.dpr = Math.min(window.devicePixelRatio || 1, 4);
    this.cssW = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
    this.cssH = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
    this.w = Math.round(this.cssW * this.dpr);
    this.h = Math.round(this.cssH * this.dpr);
    this.ui = this.unit ?? uiUnit(this.w, this.h);
    this.safe = readSafeArea(this.dpr);
    this.touch = this.touch || navigator.maxTouchPoints > 0 || "ontouchstart" in window;
  }

  /**
   * Lays menus out at `unit` until called with null. Type at one pixel per font pixel cannot shrink with a menu that
   * zooms out, so a menu that does not fit is laid out again at the smaller unit instead.
   */
  setUnit(unit: number | null): void {
    this.unit = unit;
    this.ui = unit ?? uiUnit(this.w, this.h);
  }

  get portrait(): boolean {
    return this.h > this.w;
  }

  get uiW(): number {
    return Math.floor(this.w / this.ui);
  }

  get uiH(): number {
    return Math.floor(this.h / this.ui);
  }

  get cssPx(): number {
    return this.dpr;
  }

  safeUi(): Insets {
    const u = this.ui;
    return {
      top: Math.ceil(this.safe.top / u),
      right: Math.ceil(this.safe.right / u),
      bottom: Math.ceil(this.safe.bottom / u),
      left: Math.ceil(this.safe.left / u),
    };
  }
}

function readSafeArea(dpr: number): Insets {
  const probe = document.getElementById("safe-probe");
  if (!probe) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const cs = getComputedStyle(probe);
  const px = (v: string) => Math.round((Number.parseFloat(v) || 0) * dpr);
  return {
    top: px(cs.paddingTop),
    right: px(cs.paddingRight),
    bottom: px(cs.paddingBottom),
    left: px(cs.paddingLeft),
  };
}
