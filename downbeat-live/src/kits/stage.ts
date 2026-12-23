import { Container, Sprite, Texture } from "pixi.js";
import { icon, NS } from "../art.ts";
import type { CoreEvent, Layout, Stage, StageOptions, View } from "../contract.ts";

/** Placeholder stage: the original sprites, recomposed to fill the fight. The stage kit replaces it. */
const THEMES = { gate: "foundry", moth: "grotto" };
const BOSSES = { gate: "warden", moth: "moth" };
const FLOOR = 152;

interface Pose {
  pose: string;
  p: number;
  action: string;
}

function sheet(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = width;
  node.height = height;
  const ctx = node.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return { node, ctx };
}

/** Feet positions. Tall fights get double-size fighters and a boss whose legs sink behind the lane. */
function place({ fight }: Layout) {
  const size = fight.h >= 170 ? 2 : 1;
  const floor =
    size === 2 ? Math.max(fight.y + 200, fight.y + fight.h - 10) : fight.y + fight.h - 6;
  const middle = fight.x + fight.w / 2;
  if (size === 2) {
    return {
      size,
      floor,
      tank: { x: Math.round(fight.x + fight.w * 0.27), y: floor + 2 },
      boss: { x: Math.round(fight.x + fight.w * 0.67), y: floor - 8 },
      healer: { x: fight.x + 15, y: floor - 78 },
      archer: { x: fight.x + 42, y: floor - 86 },
    };
  }
  const spread = Math.min(150, fight.w / 2);
  return {
    size,
    floor,
    tank: { x: Math.round(middle - spread * 0.12), y: floor },
    boss: { x: Math.round(middle + spread * 0.62), y: floor - 2 },
    healer: { x: Math.round(middle - spread * 0.82), y: floor - 5 },
    archer: { x: Math.round(middle - spread * 0.5), y: floor - 9 },
  };
}

export function createStage({ kit, boss, layout: first, reducedMotion }: StageOptions): Stage {
  const view = new Container();
  const backdrop = sheet(320, 180);
  let { node, ctx } = sheet(1, 1);
  let texture = Texture.EMPTY;
  const picture = new Sprite();
  view.addChild(picture);
  let layout = first;
  let still = reducedMotion;
  /** Milliseconds since each kind of event, and the event itself. */
  let recent = new Map<CoreEvent["type"], { event: CoreEvent; age: number }>();
  let shake = 0;
  let clock = 0;
  let spots = place(first);

  function resize(next: Layout) {
    layout = next;
    spots = place(next);
    ({ node, ctx } = sheet(next.width, next.height));
    const old = texture;
    texture = Texture.from(node);
    texture.source.scaleMode = "nearest";
    picture.texture = texture;
    if (old !== Texture.EMPTY) {
      old.destroy(true);
    }
  }

  const age = (type: CoreEvent["type"]) => recent.get(type)?.age ?? Infinity;

  function drawBackdrop(now: View, pulse: number) {
    const { size, floor } = spots;
    const bar = ((Math.floor(now.beat) % 4) + 4) % 4;
    backdrop.ctx.clearRect(0, 0, 320, 180);
    NS.drawStage(backdrop.ctx, THEMES[boss], { t: clock / 1000, beat: pulse, bar, scale: 1 });
    const width = 320 * size;
    const top = floor - FLOOR * size;
    const left = Math.round(layout.fight.x + layout.fight.w / 2 - width / 2);
    for (let i = -2; i <= 2; i++) {
      const x = left + i * width;
      if (x >= layout.width || x + width <= 0) {
        continue;
      }
      ctx.save();
      ctx.translate(i % 2 ? x + width : x, 0);
      ctx.scale(i % 2 ? -1 : 1, 1);
      if (top > 0) {
        ctx.drawImage(backdrop.node, 0, 0, 320, 1, 0, 0, width, top);
      }
      ctx.drawImage(backdrop.node, 0, 0, 320, 180, 0, top, width, 180 * size);
      const under = top + 180 * size;
      if (under < layout.height) {
        ctx.drawImage(backdrop.node, 0, 176, 320, 4, 0, under, width, layout.height - under);
      }
      ctx.restore();
    }
  }

  function tankPose(now: View): Pose {
    if (now.phase === "won") {
      return { pose: "cheer", p: 0.5, action: "weapon" };
    }
    if (now.phase === "lost") {
      return { pose: "down", p: 1, action: "weapon" };
    }
    const armed = recent.get("armed");
    if (armed && armed.age < 190 && armed.event.type === "armed") {
      const { key } = armed.event;
      return { pose: "contact", p: armed.age / 190, action: key === "w" ? "answer" : "weapon" };
    }
    const impact = recent.get("impact");
    if (impact && impact.age < 260 && impact.event.type === "impact") {
      const covered = impact.event.covered > 0;
      return { pose: covered ? "guard" : "hurt", p: impact.age / 260, action: "answer" };
    }
    const next = now.bars
      .flatMap(({ notes }) => notes)
      .find(({ state, beat }) => state === "upcoming" && beat > now.beat);
    const ahead = next ? next.beat - now.beat : 9;
    if (next && ahead < 0.3 && now.phase === "playing") {
      return { pose: "windup", p: 1 - ahead / 0.3, action: next.key === "w" ? "answer" : "weapon" };
    }
    return { pose: now.mode === "brace" ? "guard" : "idle", p: 0.6, action: "weapon" };
  }

  function bossPose(now: View) {
    if (now.phase === "won") {
      return { pose: "defeat", p: Math.min(1, age("won") / 900) };
    }
    if (age("impact") < 420) {
      return { pose: "impact", p: age("impact") / 420 };
    }
    if (age("interrupt") < 900) {
      return { pose: "stagger", p: age("interrupt") / 900 };
    }
    const { threat } = now;
    if (threat?.state === "winding" || threat?.state === "landed") {
      return threat.progress > 0.55
        ? { pose: "windup", p: threat.progress }
        : { pose: "countin", p: 0, count: Math.ceil(threat.progress * 7) };
    }
    if (age("hit") < 130) {
      return { pose: "hurt", p: age("hit") / 130 };
    }
    return { pose: "idle", p: 0 };
  }

  function bar(
    x: number,
    y: number,
    width: number,
    { share, color, thick }: { share: number; color: string; thick: number },
  ) {
    ctx.fillStyle = "#120d1f";
    ctx.fillRect(x - 1, y - 1, width + 2, thick + 2);
    ctx.fillStyle = "#3d2f6b";
    ctx.fillRect(x, y, width, thick);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.round(width * share), thick);
  }

  function effects(now: View) {
    const { size, tank, boss: enemy, archer, healer } = spots;
    const scale = size;
    const chest = 24 * size;
    if (age("hit") < 260) {
      const hit = recent.get("hit");
      const strong = hit?.event.type === "hit" && hit.event.damage > 14;
      NS.drawFx(ctx, "spark", enemy.x - 22 * size, enemy.y - 44 * size, age("hit") / 260, {
        scale: strong ? scale + 1 : scale,
      });
    }
    if (age("impact") < 420) {
      NS.drawFx(ctx, "shock", tank.x + 12 * size, tank.y, age("impact") / 420, { scale });
    }
    if (age("interrupt") < 500) {
      NS.drawFx(ctx, "ring", enemy.x - 14 * size, enemy.y - 50 * size, age("interrupt") / 500, {
        scale: scale + 1,
      });
    }
    const call = recent.get("call");
    if (call && call.age < 620 && call.event.type === "call") {
      const p = call.age / 620;
      if (call.event.actor === "healer") {
        NS.drawFx(ctx, "heal", tank.x, tank.y - chest, p, { scale });
      } else if (call.event.actor === "archer") {
        NS.drawFx(ctx, "arrow", archer.x, archer.y - chest, p, {
          scale,
          dx: enemy.x - archer.x,
          dy: enemy.y - 50 * size - archer.y + chest,
        });
      }
    }
    if (now.mode === "brace" && now.phase !== "won") {
      NS.drawFx(ctx, "ward", tank.x + 14 * size, tank.y - chest, 0.35, { scale });
    }
    const { threat } = now;
    if (threat && threat.state !== "broken" && threat.state !== "landed") {
      const image = icon(threat.answer === "interrupt" ? "charge" : "slam");
      const grow = 1 + Math.round(threat.progress * 2);
      const x = Math.round((enemy.x + tank.x) / 2 - (image.width * grow) / 2);
      const y = Math.round(tank.y - 58 * size - (image.height * grow) / 2);
      ctx.drawImage(image, x, y, image.width * grow, image.height * grow);
    }
    if (now.bars.some(({ index, bonus }) => index === now.bar && bonus === 1.5)) {
      ctx.drawImage(icon("rally"), Math.round(tank.x - 6), Math.round(tank.y - 52 * size));
    }
    void healer;
  }

  function health(now: View) {
    const { fight } = layout;
    const width = fight.w - 34;
    const share = now.bossHp.now / now.bossHp.max;
    bar(fight.x + 6, fight.y + 6, width, { share, color: "#d9414d", thick: 4 });
    const own = now.hp.now / now.hp.max;
    bar(fight.x + 6, fight.y + 14, Math.round(width * 0.45), {
      share: own,
      color: own < 0.35 ? "#ff8561" : "#3cc7b2",
      thick: 3,
    });
  }

  function update(now: View, dt: number) {
    clock += dt;
    for (const entry of recent.values()) {
      entry.age += dt;
    }
    shake = Math.max(0, shake - dt / 40);
    const pulse = ((now.beat % 1) + 1) % 1;
    const { size, tank, boss: enemy, healer, archer } = spots;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, layout.width, layout.height);
    if (shake > 0 && !still) {
      const kick = Math.ceil(shake);
      ctx.translate(Math.floor(clock / 34) % 2 ? kick : -kick, Math.floor(clock / 51) % 2 ? 1 : 0);
    }
    drawBackdrop(now, pulse);
    const glow = { attack: "#ff856118", brace: "#3cc7b22e", fill: "#ffe68030", solo: "#ffe68040" };
    ctx.fillStyle = glow[now.mode];
    ctx.fillRect(0, 0, layout.width, layout.height);
    const common = { scale: size, beat: pulse, shadow: true };
    const called = recent.get("call");
    const acting = (actor: string) =>
      called && called.age < 420 && called.event.actor === actor
        ? { pose: "contact", action: "answer", p: called.age / 420 }
        : { pose: now.phase === "won" ? "cheer" : "idle", p: 0.5 };
    NS.drawHero(ctx, "archer", archer.x, archer.y, { ...common, ...acting("archer") });
    NS.drawHero(ctx, "healer", healer.x, healer.y, { ...common, ...acting("healer") });
    NS.drawBoss(ctx, BOSSES[boss], enemy.x, enemy.y, {
      ...common,
      ...bossPose(now),
      aim: { x: -1, y: 0.2 },
      beatIndex: Math.floor(now.beat),
    });
    NS.drawHero(ctx, "tank", tank.x, tank.y, {
      ...common,
      ...tankPose(now),
      weapon: kit === "mace" ? "twin" : "blade",
    });
    effects(now);
    health(now);
    texture.source.update();
  }

  resize(first);
  return {
    view,
    resize,
    configure(options) {
      still = options.reducedMotion ?? still;
    },
    reset() {
      recent = new Map();
      shake = 0;
    },
    event(event) {
      recent.set(event.type, { event, age: 0 });
      if (event.type === "impact") {
        shake = event.covered ? 2 : 5;
      } else if (event.type === "interrupt") {
        shake = 3;
      }
    },
    update,
    anchor(name) {
      const spot = spots[name];
      return { x: spot.x, y: spot.y - (name === "boss" ? 50 : 24) * spots.size };
    },
    destroy() {
      view.destroy({ children: true });
      texture.destroy(true);
    },
  };
}
