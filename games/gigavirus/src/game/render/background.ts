import type Phaser from "phaser";
import type { StageDef } from "../../sim/types.ts";
import { CURRENT } from "../../sim/vein.ts";
import { services } from "../services.ts";
import { backgroundScale } from "./bloomScale.ts";

const CAUSTIC = `
float caustic(vec2 p, float t) {
  vec2 q = p * 0.0105;
  float c = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    q += vec2(sin(q.y * 1.7 + t * (0.35 + fi * 0.11) + fi), cos(q.x * 1.5 - t * (0.3 + fi * 0.07) + fi * 1.7)) * 0.55;
    c += abs(sin(q.x * 2.1 + sin(q.y * 1.3 + t * 0.2)) * cos(q.y * 1.9 - t * 0.25));
  }
  c = c / 3.0;
  return pow(1.0 - c, 6.0);
}
`;

const FRAG = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uTile;
uniform vec2 uTileSize;
uniform vec2 uRes;
uniform vec2 uCam;
uniform float uZoom;
uniform float uDish;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uRim;
uniform vec3 uCaustic;
uniform float uCrack;
uniform vec2 uCrackOrigin;
uniform float uGlow;
uniform float uFlow;
uniform vec4 uFlowBand;
uniform vec3 uFlowMeander;
uniform sampler2D uNextTile;
uniform vec2 uNextTileSize;
uniform vec3 uNextDeep;
uniform vec3 uNextMid;
uniform vec3 uNextCaustic;
uniform float uNext;
uniform sampler2D uBake;
uniform vec2 uBakeOrigin;
uniform vec2 uBakeSize;
varying vec2 outTexCoord;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

${CAUSTIC}
float crackLines(vec2 p, vec2 o, float amount) {
  vec2 d = p - o;
  float a = atan(d.y, d.x);
  float r = length(d);
  float seg = floor(a * 7.0 / 3.14159);
  float jag = sin(r * 0.05 + seg * 12.7) * 0.06 + sin(r * 0.013 + seg * 3.1) * 0.12;
  float local = fract((a + jag) * 7.0 / 3.14159);
  float w = 0.035 * amount;
  float line = smoothstep(w, 0.0, abs(local - 0.5) - 0.0);
  float reach = smoothstep(uDish * 1.2 * amount + 1.0, uDish * 1.2 * amount - 40.0, r);
  return line * reach * step(0.001, amount);
}

vec2 flowVel(vec2 p) {
  float d = length(p);
  if (d < 0.001) return vec2(0.0);
  float rho = d / uDish;
  float u = (rho - uFlowBand.x) / uFlowBand.y;
  float band = abs(u) < 1.0 ? (1.0 - u * u) * (1.0 - u * u) : 0.0;
  float wall = clamp((1.0 - rho) / uFlowBand.w, 0.0, 1.0);
  float core = clamp(rho / 0.12, 0.0, 1.0);
  float s = (band + uFlowBand.z * core) * wall * uFlow;
  float th = atan(p.y, p.x);
  float radial = s * uFlowMeander.x * sin(uFlowMeander.y * th - uFlowMeander.z * uTime);
  vec2 n = p / d;
  return vec2(-n.y, n.x) * s + n * radial;
}

void main() {
  vec2 screen = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uRes;
  vec2 world = uCam + (screen - uRes * 0.5) / uZoom;
  vec2 px = floor(world) + 0.5;
  float d = length(px);
  vec3 col;
  float edge = uDish;
  if (d < edge) {
    float t = d / edge;
    col = mix(uMid, uDeep, smoothstep(0.15, 1.0, t));
    vec2 deep = floor(uCam * 0.82 + (screen - uRes * 0.5) / (uZoom * 0.9)) + 0.5;
    vec2 tuv = fract(deep / uTileSize);
    vec3 tile = texture2D(uTile, (floor(tuv * uTileSize) + 0.5) / uTileSize).rgb;
    col = col * 0.55 + tile * 0.62;
    float c;
#ifdef FLOW
    if (uFlow > 0.0) {
      vec2 fv = flowVel(px);
      float period = 2.4;
      float ph0 = fract(uTime / period);
      float ph1 = fract(uTime / period + 0.5);
      float w1 = abs(ph0 - 0.5) * 2.0;
      vec2 o0 = fv * ph0 * period;
      vec2 o1 = fv * ph1 * period;
      vec2 q0 = floor((world - o0) / 2.0) * 2.0;
      vec2 q1 = floor((world - o1 + 173.0) / 2.0) * 2.0;
      float c0 = caustic(q0, uTime) + 0.6 * caustic(q0 * 0.63 + 91.0, uTime * 0.8);
      float c1 = caustic(q1, uTime) + 0.6 * caustic(q1 * 0.63 + 91.0, uTime * 0.8);
      c = mix(c0, c1, w1);
      c = floor(c * 4.0) / 4.0;
    } else
#endif
    {
      vec2 cell = floor(world / 2.0) - uBakeOrigin + 0.5;
      c = floor(texture2D(uBake, cell / uBakeSize).r * 255.0 + 0.5) / 4.0;
    }
    col += uCaustic * c * 0.16 * (1.0 - t * 0.55);
    float inner = smoothstep(edge - 26.0, edge, d);
    col *= 1.0 - inner * 0.45;
    if (d > edge - 3.0) {
      vec2 n = px / max(d, 1.0);
      float light = dot(n, normalize(vec2(-0.7, -0.7)));
      col = mix(col, uRim, 0.35 + 0.45 * max(light, 0.0));
    }
    col += uRim * uGlow * 0.12;
  } else {
    float out_ = d - edge;
    vec2 n = px / max(d, 1.0);
    float light = dot(n, normalize(vec2(-0.7, -0.7)));
    if (out_ < 16.0) {
      float band = out_ / 16.0;
      col = mix(uRim * 0.55, uDeep * 0.6, band);
      float hl = smoothstep(0.35, 0.95, light) * (1.0 - band);
      col += uRim * hl * 0.9;
      float lo = smoothstep(0.3, 0.9, -light) * (1.0 - band);
      col += uRim * lo * 0.25;
      if (out_ < 2.0) col = mix(col, uRim, 0.55);
    } else {
      float shadow = smoothstep(16.0, 110.0, out_);
      col = mix(uDeep * 0.35, uDeep * 0.28, shadow);
      col += vec3(hash(floor(world / 3.0)) * 0.012);
      float hl = smoothstep(0.85, 1.0, light) * smoothstep(60.0, 20.0, out_);
      col += uRim * hl * 0.08;
    }
  }
  float short_ = min(uRes.x, uRes.y);
  float s = short_ / 900.0;
  vec2 ctr = uRes * 0.5 - uCam * uZoom;
  float R = uDish * uZoom;
  float ds = length(screen - ctr);
  float far = smoothstep(0.55, 0.2, R / short_);
  if (ds > R) {
    if (uNext > 0.0) {
      float cellPx = max(2.0, floor(3.0 * s));
      vec2 g = floor((screen - ctr) / cellPx);
      vec2 nuv = fract(g / uNextTileSize);
      vec3 ntile = texture2D(uNextTile, (floor(nuv * uNextTileSize) + 0.5) / uNextTileSize).rgb;
      float rr = length(screen - uRes * 0.5) / length(uRes * 0.5);
      vec3 next = mix(uNextMid, uNextDeep, smoothstep(0.05, 0.9, rr)) * 0.55 + ntile * 0.62;
      float nc = caustic(g * 2.0, uTime) + 0.6 * caustic(g * 1.26 + 91.0, uTime * 0.8);
      next += uNextCaustic * floor(nc * 4.0) / 4.0 * 0.14;
      next *= 1.0 - 0.5 * smoothstep(0.35, 1.15, rr);
      col = mix(col, next, uNext);
    }
    float out2 = ds - R;
    col += uRim * far * (0.42 * exp(-out2 / (R * 0.5 + 5.0 * s)) + 0.07 * exp(-out2 / (short_ * 0.3)));
    col += uRim * uGlow * 0.12 * exp(-out2 / (R * 0.45 + 1.0));
    vec2 q = screen + uCam * uZoom * 0.15 + vec2(uTime * 4.0, -uTime * 2.5) * s;
    vec2 cell = floor(q / (70.0 * s));
    vec2 c0 = (cell + 0.2 + vec2(hash(cell), hash(cell + 17.3)) * 0.6) * 70.0 * s;
    float rad = (2.0 + hash(cell + 5.1) * 6.0) * s;
    float md = length(q - c0);
    float mote = (smoothstep(rad, rad * 0.3, md) * 0.6 + smoothstep(rad * 0.6, rad, md) * smoothstep(rad * 1.15, rad, md) * 0.5) * step(0.5, hash(cell + 9.7));
    col += mix(uCaustic, uRim, hash(cell + 2.2)) * mote * far * (0.1 + 0.16 * hash(cell + 3.3));
  }
  float ring = smoothstep(1.6 * s + 0.5, 0.0, abs(ds - R)) * far;
  col = mix(col, uRim, ring * 0.85);
  if (uCrack >= 0.001) {
    float cr = crackLines(px, uCrackOrigin, uCrack);
    col = mix(col, vec3(1.0, 0.92, 1.0), cr * 0.85);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

const BAKE_FRAG = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform vec2 uBakeOrigin;
uniform float uTime;
varying vec2 outTexCoord;
${CAUSTIC}
void main() {
  vec2 cp = (uBakeOrigin + floor(gl_FragCoord.xy)) * 2.0;
  float c = caustic(cp, uTime) + 0.6 * caustic(cp * 0.63 + 91.0, uTime * 0.8);
  gl_FragColor = vec4(floor(c * 4.0) / 255.0, 0.0, 0.0, 1.0);
}
`;

let bakes = 0;

function rgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export interface BackgroundState {
  camX: number;
  camY: number;
  zoom: number;
  crack: number;
  crackX: number;
  crackY: number;
  glow: number;
  flow: number;
  next: number;
}

export class DishBackground {
  readonly shader: Phaser.GameObjects.Shader;
  /**
   * What the scene adds to its layer: the shader itself, or on a software renderer the
   * image it renders into at the software background scale, stretched to the screen.
   */
  readonly view: Phaser.GameObjects.Shader | Phaser.GameObjects.Image;
  readonly state: BackgroundState = {
    camX: 0,
    camY: 0,
    zoom: 1,
    crack: 0,
    crackX: 0,
    crackY: 0,
    glow: 0,
    flow: 0,
    next: 0,
  };
  private readonly stage: StageDef;
  private readonly scene: Phaser.Scene;
  private readonly bake: Phaser.GameObjects.Shader;
  private readonly bakeOrigin = [0, 0];
  private readonly bakeSize = [1, 1];

  private readonly scale: number;

  constructor(scene: Phaser.Scene, stage: StageDef, next: StageDef = stage, software = false) {
    this.scene = scene;
    this.scale = backgroundScale(software);
    this.stage = stage;
    const tile = services.art.get(stage.bgBaseKey);
    const nextTile = services.art.get(next.bgBaseKey);
    const { w, h } = services.layout;
    const p = stage.palette;
    const n = next.palette;
    const flows = stage.twist === "current";
    const bakeKey = `dish.causticBake.${++bakes}`;
    this.bake = scene.make.shader(
      {
        config: {
          name: "DishCausticBake",
          fragmentSource: BAKE_FRAG,
          setupUniforms: (setUniform: (name: string, value: number | Array<number>) => void) => {
            setUniform("uBakeOrigin", this.bakeOrigin);
            setUniform("uTime", this.scene.time.now / 1000);
          },
        },
        width: 1,
        height: 1,
      },
      false,
    );
    this.bake.setRenderToTexture(bakeKey);
    const config: Phaser.Types.GameObjects.Shader.ShaderQuadConfig = {
      name: flows ? "DishBackgroundFlow" : "DishBackground",
      fragmentSource: flows
        ? FRAG.replace("precision highp float;", "precision highp float;\n#define FLOW")
        : FRAG,
      initialUniforms: {
        uTile: 0,
        uDeep: rgb(p.bgDeep),
        uMid: rgb(p.bgMid),
        uRim: rgb(p.rim),
        uCaustic: rgb(p.caustic),
        uNextTile: 1,
        uNextDeep: rgb(n.bgDeep),
        uNextMid: rgb(n.bgMid),
        uNextCaustic: rgb(n.caustic),
      },
      setupUniforms: (setUniform: (name: string, value: number | Array<number>) => void) => {
        const s = this.state;
        const L = services.layout;
        setUniform("uRes", [L.w, L.h]);
        setUniform("uCam", [s.camX, s.camY]);
        setUniform("uZoom", s.zoom);
        setUniform("uDish", this.stage.arenaRadius);
        setUniform("uTime", this.scene.time.now / 1000);
        setUniform("uTileSize", [tile.fw, tile.fh]);
        setUniform("uCrack", s.crack);
        setUniform("uCrackOrigin", [s.crackX, s.crackY]);
        setUniform("uGlow", s.glow);
        setUniform("uFlow", s.flow);
        setUniform("uNext", s.next);
        setUniform("uNextTileSize", [nextTile.fw, nextTile.fh]);
        setUniform("uFlowBand", [
          CURRENT.bandCenter,
          CURRENT.bandHalfWidth,
          CURRENT.background,
          CURRENT.wallLayer,
        ]);
        setUniform("uFlowMeander", [CURRENT.meander, CURRENT.meanderLobes, CURRENT.meanderSpeed]);
        setUniform("uBake", 2);
        setUniform("uBakeOrigin", this.bakeOrigin);
        setUniform("uBakeSize", this.bakeSize);
      },
    };
    const textures = [tile.tex, nextTile.tex, bakeKey];
    if (this.scale < 1) {
      const viewKey = `dish.background.${bakes}`;
      this.shader = scene.make.shader(
        {
          config,
          width: Math.ceil(w * this.scale),
          height: Math.ceil(h * this.scale),
          textures,
        },
        false,
      );
      this.shader.setRenderToTexture(viewKey);
      this.view = scene.add.image(0, 0, viewKey).setDisplaySize(w, h);
      this.shader.once("destroy", () => scene.textures.remove(viewKey));
    } else {
      this.shader = scene.add.shader(config, 0, 0, w, h, textures);
      this.view = this.shader;
    }
    this.view.setOrigin(0, 0);
    this.view.setDepth(-1000);
    const events = scene.game.events;
    const bake = (): void => {
      this.bakeCaustics();
      this.renderView();
    };
    events.on("prerender", bake);
    this.view.once("destroy", () => {
      if (this.view !== this.shader) {
        this.shader.destroy();
      }
      events.off("prerender", bake);
      this.bake.destroy();
      scene.textures.remove(bakeKey);
    });
  }

  /**
   * The caustic is drawn in 2-world-unit cells, so it is worked out once per
   * cell into a small texture each frame and the full-screen pass reads it back.
   * The Vein's flowing current offsets every pixel differently and stays per pixel.
   */
  private bakeCaustics(): void {
    const s = this.state;
    if (s.flow > 0 || !this.view.visible || !this.scene.sys.isVisible()) {
      return;
    }
    const { w, h } = services.layout;
    this.bakeOrigin[0] = Math.floor((s.camX - w / 2 / s.zoom) / 2) - 1;
    this.bakeOrigin[1] = Math.floor((s.camY - h / 2 / s.zoom) / 2) - 1;
    const needW = Math.ceil(w / s.zoom / 2) + 3;
    const needH = Math.ceil(h / s.zoom / 2) + 3;
    let bw = this.bake.width;
    let bh = this.bake.height;
    if (needW > bw || needH > bh || needW * needH * 2 < bw * bh) {
      bw = needW;
      bh = needH;
      this.bake.setSize(bw, bh);
    }
    this.bakeSize[0] = bw;
    this.bakeSize[1] = bh;
    this.bake.renderImmediate();
  }

  /** On a software renderer, draws the background into its reduced-size image after the caustic bake. */
  private renderView(): void {
    if (this.view === this.shader || !this.view.visible || !this.scene.sys.isVisible()) {
      return;
    }
    this.shader.renderImmediate();
  }

  resize(): void {
    const { w, h } = services.layout;
    if (this.view === this.shader) {
      this.shader.setSize(w, h);
      return;
    }
    this.shader.setSize(Math.ceil(w * this.scale), Math.ceil(h * this.scale));
    this.view.setDisplaySize(w, h);
  }
}
