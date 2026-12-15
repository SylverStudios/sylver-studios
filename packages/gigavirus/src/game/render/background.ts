import type Phaser from "phaser";
import type { StageDef } from "../../sim/types.ts";
import { CURRENT } from "../../sim/vein.ts";
import { services } from "../services.ts";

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
varying vec2 outTexCoord;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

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
    vec2 cp = floor(world / 2.0) * 2.0;
    float c;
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
    } else {
      c = caustic(cp, uTime) + 0.6 * caustic(cp * 0.63 + 91.0, uTime * 0.8);
    }
    c = floor(c * 4.0) / 4.0;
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
      col = mix(uDeep * 0.35, vec3(0.008, 0.024, 0.028), shadow);
      col += vec3(hash(floor(world / 3.0)) * 0.012);
      float hl = smoothstep(0.85, 1.0, light) * smoothstep(60.0, 20.0, out_);
      col += uRim * hl * 0.08;
    }
  }
  float cr = crackLines(px, uCrackOrigin, uCrack);
  col = mix(col, vec3(1.0, 0.92, 1.0), cr * 0.85);
  gl_FragColor = vec4(col, 1.0);
}
`;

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
}

export class DishBackground {
  readonly shader: Phaser.GameObjects.Shader;
  readonly state: BackgroundState = {
    camX: 0,
    camY: 0,
    zoom: 1,
    crack: 0,
    crackX: 0,
    crackY: 0,
    glow: 0,
    flow: 0,
  };
  private readonly stage: StageDef;
  private readonly scene: Phaser.Scene;

  constructor(scene: Phaser.Scene, stage: StageDef) {
    this.scene = scene;
    this.stage = stage;
    const tile = services.art.get(stage.bgBaseKey);
    const { w, h } = services.layout;
    const p = stage.palette;
    this.shader = scene.add.shader(
      {
        name: "DishBackground",
        fragmentSource: FRAG,
        initialUniforms: {
          uTile: 0,
          uDeep: rgb(p.bgDeep),
          uMid: rgb(p.bgMid),
          uRim: rgb(p.rim),
          uCaustic: rgb(p.caustic),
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
          setUniform("uFlowBand", [
            CURRENT.bandCenter,
            CURRENT.bandHalfWidth,
            CURRENT.background,
            CURRENT.wallLayer,
          ]);
          setUniform("uFlowMeander", [CURRENT.meander, CURRENT.meanderLobes, CURRENT.meanderSpeed]);
        },
      },
      0,
      0,
      w,
      h,
      [tile.tex],
    );
    this.shader.setOrigin(0, 0);
    this.shader.setDepth(-1000);
  }

  resize(): void {
    const { w, h } = services.layout;
    this.shader.setSize(w, h);
  }
}
