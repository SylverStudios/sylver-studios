import { head } from "../../downbeat-training/src/groove/head.ts";
import { across, drawLane } from "../../downbeat-training/src/groove/lane.ts";
import type {
  LaneChoices,
  LaneGhost,
  LaneHold,
  LaneNote,
} from "../../downbeat-training/src/groove/lane.ts";
import { brushFor, hex } from "./brush.ts";
import type { BarView, CoreEvent, Key, Layout, NoteView, Partner, Seat, View } from "./contract.ts";
import { judge, VERDICT_COLOR } from "./feedback.ts";
import type { Verdict } from "./feedback.ts";
import type { Painter } from "./painter.ts";
import { iconTexture } from "./plates.ts";
import { signOf } from "./signs.ts";
import {
  COMBO_COLOR,
  COMBO_SIGN,
  DUSK,
  EMBER,
  FLOW_COLOR,
  HAND_COLOR,
  HAZE,
  HEALER_COLOR,
  INK,
  LEAF,
  LIGHT,
  MINT,
  MODE_COLOR,
  PARTNER_COLOR,
  RED,
  SEAT_COLOR,
  SEAT_ICON,
  SKY,
  TEAL,
  TYPE_COLOR,
  WHITE,
} from "./theme.ts";

type Mate = Partner | "tank";
/** The other two, as each character sees them. */
const MATES: Record<Seat, Array<Mate>> = { tank: ["archer", "healer"], healer: ["archer", "tank"] };
const POP_MS: Record<Verdict, number> = {
  perfect: 300,
  early: 400,
  late: 400,
  shut: 400,
  free: 160,
  miss: 460,
  bare: 420,
};
const HOP_MS = 220;
/** Room over the row for the sign on the 1 that closes the song. */
const SIGN_Y = 4;
/** The three openings on a 1, left to right as the pads are. */
const ORDER: Array<Key> = ["guard", "light", "heavy"];

interface Pop {
  key: Key;
  verdict: Verdict;
  offset: number;
  age: number;
  boosted: boolean;
}
/** What to point at on one 1: the first minute and the replay of a loss. */
export interface Coach {
  beat: number;
  keys: Array<Key>;
}
export interface LaneMood {
  coach: Coach | null;
}

/** The crash that still needs stacks, if there is one. */
export function openCrash({ crash, warded }: View) {
  const live =
    crash?.state === "waiting" || crash?.state === "winding" || crash?.state === "landed";
  return live && !crash.dome && !warded ? crash : null;
}

/** One character's own side of a bar, held and shut pads included. */
export const sideOf = (bar: BarView, seat: Seat): BarView =>
  seat === "tank" ? bar : { ...bar, ...bar.healer!, notes: bar.parts.healer };
export const heldBy = (view: View, seat: Seat) => (seat === "tank" ? view.held : view.healer!.held);
export const closedFor = (view: View, seat: Seat) =>
  seat === "tank" ? view.closed : view.healer!.closed;

export type Area = Pick<Layout, "lane" | "strip">;

/** One character's rolling score. Notes travel right to left and are played on the hit line. */
export class Lane {
  #pops: Array<Pop> = [];
  #hops: Record<Mate, { age: number; hit: boolean }> = {
    tank: { age: Infinity, hit: true },
    archer: { age: Infinity, hit: true },
    healer: { age: Infinity, hit: true },
  };
  #layout: Area;
  #at: (beat: number) => number = () => 0;
  readonly #painter: Painter;
  readonly #seat: Seat;

  constructor(painter: Painter, layout: Area, seat: Seat) {
    this.#painter = painter;
    this.#layout = layout;
    this.#seat = seat;
  }

  resize(layout: Area) {
    this.#layout = layout;
  }

  reset() {
    this.#pops = [];
    for (const name of Object.values(this.#hops)) {
      name.age = Infinity;
    }
  }

  event(event: CoreEvent) {
    const verdict = judge(event, this.#seat);
    if (verdict) {
      this.#pops.push({ ...verdict, age: 0, boosted: false });
    } else if (event.type === "hit" && event.boosted && event.actor === this.#seat) {
      this.#pops.push({ key: event.key, verdict: "free", offset: 0, age: 0, boosted: true });
    }
    if ((event.type === "hit" || event.type === "miss") && event.actor !== this.#seat) {
      if (event.actor !== "boss") {
        this.#hops[event.actor] = { age: 0, hit: event.type === "hit" };
      }
    }
  }

  /** Moves the marks on by some milliseconds. */
  age(dt: number) {
    for (const mark of [...this.#pops, ...Object.values(this.#hops)]) {
      mark.age += dt;
    }
    this.#pops = this.#pops.filter(({ age, verdict }) => age < POP_MS[verdict]);
  }

  get #right() {
    const { x, w } = this.#layout.lane;
    return x + w;
  }

  /** `beat` can differ from view.beat while the score rolls back in after a pause. */
  draw(view: View, beat: number, { coach }: LaneMood) {
    const paint = this.#painter;
    const { lane } = this.#layout;
    const { x, y, w, h } = lane;
    this.#at = (when) => across(lane, beat, when);
    const bars = view.bars.map((bar) => sideOf(bar, this.#seat));
    const chosen = bars.filter((bar) => bar.chosen);
    const open = bars.filter((bar) => !bar.chosen);
    const held = heldBy(view, this.#seat);
    const guard = hex((this.#seat === "healer" ? HEALER_COLOR : HAND_COLOR).guard);
    const flow = hex(FLOW_COLOR[view.flow.tier]);
    const brush = brushFor(paint);
    drawLane(brush, lane, {
      beat,
      under: () => {
        for (const bar of bars) {
          this.#ground(bar);
        }
        this.#swells(view);
      },
      holds: chosen.flatMap((bar) => bar.notes.flatMap((note) => this.#hold(note, view, beat))),
      ghosts: open.flatMap((bar) => this.#ghosts(bar, view)),
      choices: open.flatMap((bar) => this.#choices(bar, view, coach)),
      notes: chosen.flatMap((bar) => bar.notes.flatMap((note) => this.#note(note, view))),
      ring: held
        ? { colour: guard, alpha: 1, fill: 0.5 }
        : { colour: flow, alpha: 0.8, fill: 0.14 },
      glow: flow,
      over: () => {
        this.#line(view, beat);
        if (held) {
          const { look, icon } = signOf(view.kit, this.#seat, "guard");
          head(brush, look, lane.hitX, lane.row);
          brush.image(icon, lane.hitX, lane.row);
        }
        if (coach) {
          this.#point(coach, beat);
        }
        this.#burst();
      },
    });
    const own = bars.find(({ index }) => index === view.bar);
    paint.rect(x, y, w, 1, own ? COMBO_COLOR[own.combo] : MODE_COLOR[view.mode]);
    this.#strip(view, beat);
    if (view.healer) {
      // Whose lane this is, by colour and face.
      const { strip } = this.#layout;
      const color = SEAT_COLOR[this.#seat];
      paint.rect(x, y, 2, h + strip.h, color);
      paint.rect(x + w - 2, y, 2, h + strip.h, color);
      paint.rect(x + 2, y + 2, 11, 11, INK);
      paint.image(iconTexture(SEAT_ICON[this.#seat]), x + 7.5, y + 7.5, {
        scale: this.#seat === "tank" ? 1 : 0.75,
        tint: this.#seat === "tank" ? color : WHITE,
      });
    }
  }

  /** The colour of each bar's combo behind its beats. */
  #ground({ start, combo, chosen, step4, types }: BarView) {
    const paint = this.#painter;
    const { x, y, h } = this.#layout.lane;
    const left = Math.max(x, this.#at(start));
    const end = step4 === 4 ? left : Math.min(this.#right, this.#at(start + 4));
    if (end > left) {
      const color = chosen ? COMBO_COLOR[combo] : HAZE;
      const quiet = combo === "offence" || combo === "mend";
      paint.rect(left, y, end - left, h, color, chosen ? (quiet ? 0.07 : 0.14) : 0.05);
      paint.rect(left, y + 1, end - left, 2, color, chosen ? 0.9 : 0.4);
      // The archer's support bar: the tank's strikes land harder here.
      if (this.#seat === "tank" && types.archer === "support") {
        paint.rect(left, y + h - 2, end - left, 2, LEAF, 1);
      }
    }
  }

  /** Four notches that grow into the 1, with one pip for each stack the crash will take. */
  #swells(view: View) {
    const paint = this.#painter;
    const { y, h } = this.#layout.lane;
    const crashes = [view.phrase.crash, view.next?.crash, view.crash].filter(
      (crash, i, all) => crash && all.findIndex((other) => other?.beat === crash.beat) === i,
    );
    for (const crash of crashes) {
      if (!crash) {
        continue;
      }
      const done = crash.state === "blocked" || crash.state === "hit";
      const domed = crash.dome || (!done && crash.state !== "landed" && view.healer?.dome.up);
      const safe = domed || crash.state === "blocked";
      const color = safe ? TEAL : RED;
      this.#swell(crash.beat, color, done);
      const left = this.#at(crash.beat - 0.55);
      if (!this.#seen(crash.beat - 0.55)) {
        continue;
      }
      if (domed) {
        paint.image(iconTexture("dome"), left, y + h - 7, { tint: MINT });
        continue;
      }
      for (let i = 0; i < crash.size; i++) {
        paint.image(iconTexture("pip"), left + (i - (crash.size - 1) / 2) * 7, y + h - 5, {
          alpha: done ? 0.4 : 1,
        });
      }
    }
    const closing = view.bars.find(({ step4 }) => step4 === 4);
    if (closing) {
      this.#swell(closing.start, LIGHT, false);
      if (this.#seen(closing.start)) {
        for (let i = -1; i <= 1; i++) {
          paint.image(iconTexture("signFill"), this.#at(closing.start) + i * 8, y + SIGN_Y, {
            tint: LIGHT,
          });
        }
      }
    }
  }

  #seen(beat: number) {
    const { x } = this.#layout.lane;
    const left = this.#at(beat);
    return left > x + 12 && left < this.#right - 4;
  }

  #swell(lands: number, color: number, done: boolean) {
    const paint = this.#painter;
    const { x, y, h, row } = this.#layout.lane;
    for (let i = 0; i < 4; i++) {
      const left = Math.max(x, this.#at(lands - 4 + i) + 1);
      const end = Math.min(this.#right, this.#at(lands - 3 + i));
      const half = (y + h - row - 1) * ((i + 1) / 4);
      paint.rect(left, row - half, end - left, half * 2, color, done ? 0.1 : 0.22 + i * 0.09);
    }
    const at = this.#at(lands);
    if (at > x - 12 && at < this.#right + 12) {
      const left = Math.max(x, at - 3);
      const end = Math.min(this.#right, at + 4);
      paint.rect(left, y + 3, end - left, h - 5, color, done ? 0.12 : 0.55);
    }
  }

  /** A wild press closes the strikes for a moment: the ring on the line is shut. */
  #line(view: View, beat: number) {
    const paint = this.#painter;
    const { hitX, row } = this.#layout.lane;
    const closed = closedFor(view, this.#seat);
    const until = closed.light ?? closed.heavy;
    if (heldBy(view, this.#seat)) {
      paint.frame(hitX - 9, row - 9, 19, 19, WHITE);
    } else if (until !== null) {
      const shut = Math.min(1, until - beat);
      paint.rect(hitX - 8, row - 8, 17, 17, INK, 0.9);
      for (let i = 0; i < Math.ceil(shut * 9); i++) {
        paint.rect(hitX - 8, row - 8 + i * 2, 17, 1, HAZE, 0.8);
      }
      paint.frame(hitX - 9, row - 9, 19, 19, HAZE);
      paint.image(iconTexture("signNo"), hitX + 0.5, row + 0.5, { tint: 0xf7_ef_d8 });
    }
  }

  #fade(left: number) {
    const { x } = this.#layout.lane;
    return Math.max(0, Math.min(1, (this.#right - left) / 14, (left - x - 6) / 8));
  }

  /** A held guard is a bar: bright while it is down, dim once let go early. */
  #hold({ beat, hold = 0, state }: NoteView, view: View, now: number): Array<LaneHold> {
    const down = state === "hit" || state === "locked";
    if (!hold || (down && now > beat + hold)) {
      return [];
    }
    const held = heldBy(view, this.#seat);
    const colour = state === "miss" ? RED : down && !held ? HAZE : TEAL;
    const alpha = down && held ? 0.9 : 0.55;
    return [{ from: down ? now : beat, to: beat + hold, colour: hex(colour), alpha }];
  }

  #note({ state, beat, key, move }: NoteView, view: View): Array<LaneNote> {
    if (state === "hit" || state === "locked") {
      return [];
    }
    const missed = state === "miss";
    return [
      {
        ...signOf(view.kit, this.#seat, key),
        beat,
        ok: !missed,
        alpha: this.#fade(this.#at(beat)),
        drop: missed ? Math.min(7, (view.beat - beat) * 7) : 0,
        ring: move === "solo" && !missed ? hex(LIGHT) : undefined,
      },
    ];
  }

  /** An open bar: what is left of the last combo, faint. */
  #ghosts({ start, ghosts }: BarView, view: View): Array<LaneGhost> {
    return ghosts
      .filter((note) => note.step > 0)
      .map(({ step, key, hold = 0 }) => ({
        ...signOf(view.kit, this.#seat, key),
        beat: start + step,
        until: start + step + hold,
        alpha: this.#fade(this.#at(start + step)) * 0.7,
      }));
  }

  /** The three openings on its 1, side by side. */
  #choices(bar: BarView, view: View, coach: Coach | null): Array<LaneChoices> {
    const at = this.#at(bar.start);
    if (at < this.#layout.lane.hitX - 14 || at > this.#right - 3) {
      return [];
    }
    const beating = ((view.beat % 1) + 1) % 1 < 0.5;
    const options = ORDER.flatMap((key) => bar.openings.filter((each) => each.key === key)).map(
      ({ key, ready, combo }) => ({
        ...signOf(view.kit, this.#seat, key),
        ready,
        alpha: this.#fade(at),
        // The one being taught, and the earned one once it is ready.
        lit:
          (coach?.beat === bar.start && coach.keys.includes(key)) ||
          (ready && beating && (combo === "solo" || combo === "dome")),
      }),
    );
    return [{ beat: bar.start, options }];
  }

  #point({ beat }: Coach, now: number) {
    const { row, hitX } = this.#layout.lane;
    const paint = this.#painter;
    if (now > beat + 0.5) {
      return;
    }
    const grow = Math.round(1 + Math.cos(now * Math.PI * 2));
    for (const x of new Set([Math.max(hitX, this.#at(beat)), hitX])) {
      const size = 12 + grow;
      if (x < this.#right - 14) {
        for (const [sx, sy] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]) {
          const cx = x + sx * size;
          const cy = row + sy * size;
          paint.rect(Math.min(cx, cx - sx * 5), cy - 1, 6, 2, WHITE);
          paint.rect(cx - 1, Math.min(cy, cy - sy * 5), 2, 6, WHITE);
        }
      }
    }
  }

  #burst() {
    const paint = this.#painter;
    const { hitX, beatW, row } = this.#layout.lane;
    for (const pop of this.#pops) {
      const { key, verdict, offset, boosted } = pop;
      const p = pop.age / POP_MS[verdict];
      const y = row;
      const color = VERDICT_COLOR[verdict];
      const fade = 1 - p * p;
      if (boosted) {
        // Leaves fly up: the archer's support made it land harder.
        for (let i = 0; i < 6; i++) {
          const left = hitX - 10 + i * 4;
          paint.rect(left, y - 8 - p * (10 + (i % 3) * 5), 3, 3, LEAF, fade);
        }
      } else if (verdict === "perfect") {
        paint.rect(hitX - 10, y - 10, 21, 21, WHITE, (1 - p) * 0.9);
        const reach = 9 + p * 15;
        for (let i = 0; i < 12; i++) {
          const angle = (i / 12) * Math.PI * 2;
          paint.rect(
            Math.round(hitX + Math.cos(angle) * reach) - 1,
            Math.round(y + Math.sin(angle) * reach) - 1,
            3,
            3,
            i % 2 ? color : HAND_COLOR[key],
            fade,
          );
        }
      } else if (verdict === "early" || verdict === "late") {
        // The gap itself: early stops short of the line, late has gone past it.
        const side = verdict === "early" ? 1 : -1;
        const gap = Math.max(4, Math.abs(offset) * beatW);
        const edge = hitX + side * gap;
        paint.rect(Math.min(hitX, edge), y - 4, gap, 9, color, fade * 0.85);
        paint.rect(edge - 1, y - 10, 3, 21, WHITE, fade);
      } else if (verdict === "miss") {
        // The note breaks: two halves of an empty ring fall apart.
        for (let i = 0; i < 16; i++) {
          const angle = ((i + 0.5) / 16) * Math.PI * 2;
          const side = Math.cos(angle) > 0 ? 1 : -1;
          paint.rect(
            Math.round(hitX + Math.cos(angle) * 10 + side * (1 + p * 7)) - 1,
            Math.round(y + Math.sin(angle) * 10 + p * p * 9) - 1,
            3,
            3,
            color,
            fade,
          );
        }
      } else if (verdict === "bare") {
        // A bang with no shield up: point to the guard row.
        paint.frame(hitX - 11, y - 11, 23, 23, SKY, fade);
        const raise = this.#seat === "tank" ? "shield" : "charm";
        paint.image(iconTexture(raise), hitX + 0.5, row + 0.5, { alpha: fade });
        for (let i = 0; i < 4; i++) {
          paint.rect(hitX - 6 + i * 2, y - 13 - i * 2, 13 - i * 4, 2, SKY, fade);
        }
      } else {
        const shake = Math.floor(pop.age / 30) % 2 ? 1 : -1;
        paint.frame(hitX - 11 + shake, y - 11, 23, 23, color, fade);
      }
    }
  }

  /** What a teammate is doing in a bar, once it is known. */
  #doing(view: View, bar: BarView, name: Mate) {
    if (name === "tank" || (name === "healer" && view.healer)) {
      const { combo, chosen } = name === "tank" ? bar : bar.healer!;
      if (!chosen) {
        return null;
      }
      const shield = combo === "defence" || combo === "ward";
      return {
        sign: COMBO_SIGN[combo],
        color: shield ? SEAT_COLOR[name] : COMBO_COLOR[combo],
        // The pictures keep their own colours, but for the shield, which says whose it is.
        tint: combo === "defence" ? SEAT_COLOR.tank : WHITE,
        quiet: combo === "offence" || combo === "mend",
      };
    }
    const type = bar.types[name];
    // The dome is the healer's own support, and stops a crash.
    const domed = name === "healer" && type === "support";
    return {
      sign: domed ? ("dome" as const) : type,
      color: TYPE_COLOR[type],
      tint: domed ? MINT : TYPE_COLOR[type],
      quiet: type === "offence",
    };
  }

  /** The other two players, bar by bar: only the kind of thing each is doing. */
  #strip(view: View, beat: number) {
    const paint = this.#painter;
    const { x, y, w, h } = this.#layout.strip;
    const { hitX } = this.#layout.lane;
    const row = Math.floor(h / 2);
    paint.rect(x, y, w, h, INK, 0.92);
    for (const [i, name] of MATES[this.#seat].entries()) {
      const top = y + i * row;
      for (const bar of view.bars) {
        const from = Math.max(hitX - 8, this.#at(bar.start) + 1);
        const to = Math.min(this.#right, this.#at(bar.start + 4));
        const doing = bar.step4 === 4 || to - from < 2 ? null : this.#doing(view, bar, name);
        if (!doing) {
          continue;
        }
        const { sign, color, tint, quiet } = doing;
        const current = beat >= bar.start && beat < bar.start + 4;
        paint.rect(from, top + 1, to - from, row - 2, color, quiet ? 0.12 : 0.3);
        if (to - from >= 9) {
          paint.image(iconTexture(sign), from + 6, top + row / 2, {
            tint,
            alpha: current || !quiet ? 1 : 0.65,
          });
        }
      }
      const hop = this.#hops[name];
      const lit = Math.max(0, 1 - hop.age / HOP_MS);
      const own = name === "tank" ? SEAT_COLOR.tank : PARTNER_COLOR[name];
      paint.rect(x, top + 1, 12, row - 2, hop.hit ? own : EMBER, lit * 0.7);
      const face = name === "tank" ? "tank" : name === "healer" && view.healer ? "mend" : name;
      const small = face === "mend" ? 0.75 : 1;
      paint.image(iconTexture(face), x + 6, top + row / 2 - (hop.hit ? lit * 2 : -lit * 2), {
        scale: small,
        alpha: 0.9,
        tint: name === "tank" ? SEAT_COLOR.tank : WHITE,
      });
    }
    paint.rect(x, y, w, 1, DUSK);
    paint.rect(hitX, y, 1, h, WHITE, 0.5);
    paint.rect(x, y + h - 1, w, 1, DUSK);
  }
}
