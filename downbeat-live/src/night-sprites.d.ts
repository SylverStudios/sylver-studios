/** The original pixel kit. It draws keycaps, text, menu portraits and the placeholder stage. */
declare module "*night-sprites.js" {
  interface SpriteOptions {
    pose?: string;
    p?: number;
    beat?: number;
    beatIndex?: number;
    bar?: number;
    count?: number;
    t?: number;
    action?: string;
    weapon?: string;
    aim?: { x: number; y: number };
    x?: number;
    y?: number;
    dx?: number;
    dy?: number;
    pan?: number;
    scale?: number;
    flip?: boolean;
    flash?: boolean;
    alpha?: number;
    shadow?: boolean;
    state?: string;
    pressed?: boolean;
  }
  interface TextOptions {
    scale?: number;
    color?: string;
    align?: string;
    outline?: boolean;
  }
  type Draw<Args extends Array<unknown>> = (
    ctx: CanvasRenderingContext2D,
    name: string,
    ...args: Args
  ) => void;
  const kit: {
    PAL: Record<string, string>;
    textWidth: (text: string) => number;
    drawText: Draw<[x: number, y: number, options?: TextOptions]>;
    drawKey: Draw<[x: number, y: number, options?: SpriteOptions]>;
    drawHero: Draw<[x: number, y: number, options: SpriteOptions]>;
    drawBoss: Draw<[x: number, y: number, options: SpriteOptions]>;
    drawStage: Draw<[options: SpriteOptions]>;
    drawFx: Draw<[x: number, y: number, progress: number, options?: SpriteOptions]>;
  };
  export default kit;
}
