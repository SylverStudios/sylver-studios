// The pool of liquid silver with the games hovering over it as foil cards. Each card is drawn
// where its link sits in the page, so the links keep the layout, the keyboard and the click.
// Ported from the design's table.ts; what changed is that the cards come from the page's Model
// and the pool outlives a change of page.
import * as T from "three";
import { bath } from "./bath.ts";
import { album, object3d } from "./card.ts";
import { type Move, underway } from "../travel.ts";
import { type Face, slot } from "./face.ts";

/**
 * A card on its way between pages: risen out of the silver or sunk into it, or the one card whose game is opening out of it or closing back into it.
 */
interface Pass {
  readonly how: "depth" | "game";
  readonly out: boolean;
  readonly from: number;
  readonly span: number;
  /** The liquid has answered it. */
  wet: boolean;
}

const unit = (x: number) => Math.min(1, Math.max(0, x));
const growth = 0.16;
/** Arrives a little past its place and settles back. */
const settle = (p: number) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;
/**
 * How far from square, in radians, a card may be and still show its front. A little more than a
 * card leans under the pointer, so a card that rests on its front never counts as turned.
 */
const FACING = 0.6;

/**
 * How long, in milliseconds, the pool goes on after the visitor last did something to the page,
 * even if the browser says its window is not in front.
 */
const AWAKE = 3000;

export interface Table {
  readonly cards: ReadonlyArray<Face>;
  /** How many half turns each card has been flipped, by slug. */
  readonly turns: Readonly<Record<string, number>>;
  /** A reading page is in front: the pool holds still and takes no pointer. */
  readonly quiet: boolean;
}

export interface Report {
  /** The first frame is on screen. */
  readonly live: () => void;
  /** The browser took the drawing context away. */
  readonly lost: () => void;
  /** A card was flicked over: -1 to the left, 1 to the right. */
  readonly flick: (slug: string, by: number) => void;
}

export function pool(canvas: HTMLCanvasElement, report: Report) {
  const renderer = new T.WebGLRenderer({ canvas });
  const { extensions } = renderer;
  if (!extensions.has("EXT_color_buffer_float") && !extensions.has("EXT_color_buffer_half_float")) {
    renderer.dispose();
    throw new Error("This browser cannot draw into the textures the liquid needs.");
  }
  renderer.autoClear = false;
  const dims = new T.Vector2(),
    // The canvas may reach past the window above and below (styles.css says where and why).
    // This is the window's own size.
    view = new T.Vector2(),
    box = new T.Vector2(),
    camera = new T.PerspectiveCamera(),
    scene = new T.Scene();
  const underside = new T.PerspectiveCamera();
  const reflection = new T.WebGLRenderTarget(1, 1, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  renderer.setClearColor(0, 0);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  /** A phone or a tablet, where a page on the screen is a page in use. */
  const handheld = matchMedia("(hover: none)");
  const water = bath(renderer, dims, view, box, reflection.texture);
  let dirty = true,
    /** How far the canvas reaches above the window, and as far below it. */
    reach = 0;
  let table: Table = { cards: [], turns: {}, quiet: true };
  const target = (face: Face) => (table.turns[face.slug] ?? 0) * Math.PI;
  const pass = (move: Move, slug: string, out: boolean, place: number): Pass | undefined => {
    if (reduced.matches) return undefined;
    const [how, span, wait, apart] =
      move.slug === slug
        ? (["game", out ? 260 : 620, 0, 0] as const)
        : (["depth", out ? 300 : 540, out ? 0 : 90, out ? 30 : 55] as const);
    return { how, out, from: move.at + wait + apart * place, span, wet: false };
  };
  const pictures = album(() => (dirty = true));
  /**
   * The slabs of the cards that were put away, for the next ones dealt. They are kept because a
   * program goes with the last material that uses it, and compiling it again holds the page up.
   */
  const spare: Array<ReturnType<typeof object3d>> = [];
  function build(face: Face, i: number) {
    const body = spare.shift() ?? object3d(water.u, pictures);
    body.dress(face);
    scene.add(body.group);
    const yaw = target(face);
    return {
      body,
      face,
      link: null as HTMLElement | null,
      i,
      yaw,
      pitch: 0,
      vy: 0,
      vp: 0,
      target: yaw,
      drag: false,
      moved: false,
      /** How far the pointer lights the card and how far it is pressed, each from 0 to 1. */
      lit: 0,
      press: 0,
      /** Where its link was when last seen, which is where a card that has left its page stays. */
      rect: undefined as DOMRect | undefined,
      pass: undefined as Pass | undefined,
    };
  }
  type Item = ReturnType<typeof build>;
  let cards: Array<Item> = [];
  /** The cards of the page that was left, until they are out of sight. */
  let gone: Array<Item> = [];
  /** The pool keeps moving until then, behind a reading page, for the cards and the liquid to finish. */
  let busy = 0;
  const light = new T.DirectionalLight(16777215, 2.4);
  light.position.set(-2, 4, 5);
  scene.add(light, new T.AmbientLight(16777215, 1.6));
  function drop(c: Item) {
    scene.remove(c.body.group);
    spare.push(c.body);
  }
  /** Lays out the cards of the page. In a move between pages, those of the page left go as it says. */
  function deal(move?: Move) {
    const leaving =
      move === undefined ? [] : cards.filter((c) => c.rect !== undefined && c.body.group.visible);
    for (const c of [...gone, ...cards]) if (!leaving.includes(c)) drop(c);
    cards = table.cards.map(build);
    gone = leaving.filter((c, i) => {
      c.pass = cards.some((card) => card.face.slug === c.face.slug)
        ? undefined
        : pass(move!, c.face.slug, true, i);
      if (c.pass === undefined) drop(c);
      return c.pass !== undefined;
    });
    if (move !== undefined) {
      cards.forEach((c, i) => (c.pass = pass(move, c.face.slug, false, i)));
      busy = move.at + 1500;
    }
    dirty = true;
  }
  // On a screen with more than 2 pixels to a CSS pixel, which is a phone, the cards are drawn at
  // the screen's own pixels, up to this many, so their lines and lettering are not stretched. The
  // liquid keeps to its own, lower number (see bath.ts). Cards use up to 1.8 on other screens,
  // where the stretch is slight and a laptop has no frame time to spare for more.
  const desktop = 1.8;
  let finest = 3;
  let shownAt = 0,
    counted = 0,
    late = 0,
    strikes = 0;
  // A device that drops a quarter of its frames at its screen's own pixels goes back to the
  // desktop's number, where the cards are softer but as smooth. It is judged over 120 frames at
  // a time and has to fail twice running, so a busy moment while the page loads does not count.
  function pace(gap: number) {
    if (renderer.getPixelRatio() <= desktop) return;
    counted++;
    if (gap > 21) late++;
    if (counted < 120) return;
    strikes = late > 30 ? strikes + 1 : 0;
    counted = late = 0;
    if (strikes < 2) return;
    finest = desktop;
    renderer.setPixelRatio(finest);
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, devicePixelRatio > 2 ? finest : desktop));
    dims.set(canvas.clientWidth, canvas.clientHeight);
    reach = Math.max(0, -parseFloat(getComputedStyle(canvas).top) || 0);
    // The liquid and the camera are sized by the window, so they look the same however far the
    // canvas reaches past it.
    view.set(dims.x, dims.y - 2 * reach);
    camera.position.z = Math.max(1380, view.y * 1.8);
    camera.fov = (Math.atan((dims.y * 0.5) / camera.position.z) * 360) / Math.PI;
    camera.aspect = dims.x / dims.y;
    camera.near = 100;
    camera.far = camera.position.z + 1100;
    camera.updateProjectionMatrix();
    renderer.setSize(dims.x, dims.y, false);
    reflection.setSize(Math.round(dims.x * 0.55), Math.round(dims.y * 0.55));
    // Three.js also makes a target's mipmaps as it allocates it. Nothing is drawn there yet, so
    // the browser has to fill it with zeros first, and Firefox warns of it.
    reflection.texture.generateMipmaps = false;
    renderer.initRenderTarget(reflection);
    reflection.texture.generateMipmaps = true;
    underside.copy(camera);
    underside.position.z *= -1;
    underside.lookAt(0, 0, 0);
    water.fit();
    // Above the window there is only liquid: no card (see frame), and no shadow of one.
    water.u.brim.value = 1 - reach / dims.y;
    deal();
  }
  resize();
  const obs = new ResizeObserver(() => {
    if (canvas.clientWidth !== dims.x || canvas.clientHeight !== dims.y) resize();
  });
  obs.observe(canvas);
  const pointer = new T.Vector2(),
    last = new T.Vector2(),
    start = new T.Vector2(),
    ray = new T.Raycaster();
  let active = false,
    pendingSplash = false,
    touching = false,
    within = false,
    previous = 0,
    down = 0,
    velocity = 0,
    previousFrame = performance.now(),
    /** The cards' own time, which they bob by. It stops while the pool rests, so they go on from where they stood. */
    tide = previousFrame,
    /** The pool does not rest until then, nor while a finger is down. */
    awake = 0,
    fingers = 0,
    id = 0;
  let grab: Item | undefined,
    hover: Item | undefined,
    /** The card turning to its front, and its link, which is followed once the front shows. */
    opening: { readonly c: Item; readonly link: HTMLElement } | undefined,
    blocked = false,
    drawn = false;
  const ctrl = new AbortController(),
    signal = ctrl.signal;
  const aside = (e: Event) =>
    table.quiet || (e.target instanceof Element && e.target.closest("header") !== null);
  function locate(e: PointerEvent) {
    pointer.set(e.clientX - dims.x * 0.5, dims.y * 0.5 - e.clientY - reach);
    ray.setFromCamera(pointer.clone().divide(dims).multiplyScalar(2), camera);
    dirty = true;
    hover = cards.find(
      (c) =>
        (e.target instanceof Node && c.link?.contains(e.target)) ||
        (c.body.group.visible && ray.intersectObjects(c.body.faces).length > 0),
    );
  }
  function splash() {
    if (reduced.matches) return;
    water.splash(pointer);
  }
  function cancel() {
    if (grab) grab.drag = false;
    grab = hover = undefined;
    active = within = false;
  }
  // What a visitor does to the page keeps the pool moving whatever the browser says of its focus,
  // so a browser that is wrong about it never leaves the liquid still under a finger.
  for (const type of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "wheel",
    "scroll",
    "keydown",
    "click",
  ]) {
    window.addEventListener(type, () => (awake = performance.now() + AWAKE), {
      capture: true,
      passive: true,
      signal,
    });
  }
  // A finger that scrolls is no longer a pointer, and one held still says nothing.
  for (const type of ["touchstart", "touchend", "touchcancel"] as const) {
    window.addEventListener(
      type,
      (e) => {
        fingers = e.touches.length;
        awake = performance.now() + AWAKE;
      },
      { capture: true, passive: true, signal },
    );
  }
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0 || aside(e)) return;
      blocked = false;
      locate(e);
      start.copy(pointer);
      last.copy(pointer);
      active = within = true;
      touching = e.pointerType === "touch";
      grab = hover;
      pendingSplash = !grab;
      down = previous = performance.now();
      velocity = 0;
      if (grab) {
        grab.drag = true;
        grab.moved = false;
        grab.link?.setPointerCapture(e.pointerId);
      }
    },
    { signal },
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!e.isPrimary || aside(e)) return;
      locate(e);
      const clock = performance.now(),
        delta = pointer.clone().sub(last);
      if (pointer.distanceTo(start) >= 9) pendingSplash = false;
      const scrolling =
        active && touching && Math.abs(pointer.y - start.y) > Math.abs(pointer.x - start.x);
      if (within && !grab && !scrolling && (active || !hover) && !reduced.matches) {
        water.u.at.value.copy(pointer);
        water.u.impulse.value.add(delta).clampLength(0, 34);
      }
      if (grab) {
        if (pointer.distanceTo(start) > 5) {
          grab.moved = true;
          blocked = true;
        }
        velocity = 0.45 * velocity + (0.55 * delta.x) / Math.max(6, clock - previous);
      }
      within = true;
      last.copy(pointer);
      previous = clock;
    },
    { signal },
  );
  window.addEventListener(
    "pointerup",
    (e) => {
      if (!e.isPrimary || !active) return;
      locate(e);
      const dx = pointer.x - start.x,
        elapsed = performance.now() - down;
      if (grab) {
        if (pointer.distanceTo(start) > 5) blocked = true;
        if (
          Math.abs(dx) > grab.body.box.x * 0.38 &&
          (Math.abs(dx) / elapsed > 0.46 || Math.abs(velocity) > 0.61)
        ) {
          grab.target += Math.sign(dx) * Math.PI;
          report.flick(grab.face.slug, Math.sign(dx));
          dirty = true;
          blocked = true;
        }
        grab.drag = false;
      } else if (pendingSplash && !blocked && pointer.distanceTo(start) < 9) splash();
      if (e.pointerType !== "mouse") {
        hover = undefined;
        within = false;
      }
      grab = undefined;
      active = false;
      dirty = true;
    },
    { signal },
  );
  for (const type of ["focusin", "focusout"]) {
    window.addEventListener(type, () => (dirty = true), { signal });
  }
  window.addEventListener(
    "click",
    (e) => {
      const link = e.target instanceof Element ? e.target.closest<HTMLElement>(".slot") : null;
      if (link !== opening?.link) opening = undefined;
      if (!link) return;
      const hold = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      // A drag that turned a card is not a click on its link.
      if (blocked && e.detail) return hold();
      // A click for a new tab or window leaves this page, and the card, as they are.
      if (reduced.matches || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (opening) return hold();
      const c = cards.find((c) => c.link === link);
      if (!c?.body.group.visible) return;
      // A card that does not show its front turns to it first, by the shorter way from where its
      // turn is taking it. The game opens as the front comes round (see frame).
      const front = Math.round((c.yaw + 3 * c.vy) / (2 * Math.PI)) * 2 * Math.PI;
      const by = Math.round((front - c.target) / Math.PI);
      if (by !== 0) report.flick(c.face.slug, by);
      c.target = front;
      if (Math.abs(c.yaw - front) <= FACING) return;
      opening = { c, link };
      hold();
    },
    { capture: true, signal },
  );
  document.documentElement.addEventListener(
    "pointerleave",
    () => {
      if (!active) cancel();
    },
    { signal },
  );
  window.addEventListener(
    "pointercancel",
    () => {
      blocked = true;
      cancel();
    },
    { signal },
  );
  window.addEventListener(
    "scroll",
    () => {
      dirty = true;
      if (active) blocked = true;
    },
    { passive: true, signal },
  );
  reduced.addEventListener("change", () => (dirty = true), { signal });
  /** The liquid under a card answers it: a ring outward for a card that lands, a dip for one going under. */
  function answer(c: Item, ring: boolean) {
    if (ring) return water.splash(c.body.center);
    water.u.at.value.copy(c.body.center);
    water.u.hit.value = 0.55;
  }
  const sent = new WeakMap<T.Texture, number>();
  /**
   * Sends the graphics card one picture it has not had, and says whether there was one. Left to
   * itself it is sent all of a card's pictures in the frame that first shows the card, which
   * stops the page for a moment as the card is scrolled to.
   */
  function send() {
    for (const { body } of cards) {
      if (body.resize()) return true;
      for (const picture of body.textures()) {
        // A picture still on its way has no version yet.
        if (picture.version === 0 || sent.get(picture) === picture.version) continue;
        sent.set(picture, picture.version);
        renderer.initTexture(picture);
        return true;
      }
    }
    return false;
  }
  function frame(now: number) {
    id = requestAnimationFrame(frame);
    const still = reduced.matches || (table.quiet && now > busy);
    // Behind another window the pool rests: its time stops, and it is drawn only when the page has
    // changed. The document has the focus while a game in it does. It is asked at every frame,
    // because the window's own blur also comes when the focus moves into a game.
    const rest =
      !still &&
      !handheld.matches &&
      !active &&
      fingers === 0 &&
      now > Math.max(busy, awake) &&
      !document.hasFocus();
    const gap = rest ? 0 : now - previousFrame;
    const dt = Math.min(1.65, gap * 0.06);
    tide += Math.min(100, gap);
    previousFrame = now;
    if (!still && !rest && shownAt > 0) pace(now - shownAt);
    shownAt = still || rest ? 0 : now;
    if ((still || rest) && !dirty) return;
    if (!still && active && pendingSplash && !blocked && now - down >= 350) {
      splash();
      pendingSplash = false;
    }
    dirty = false;
    gone = gone.filter((c) => {
      if (!still && now < c.pass!.from + c.pass!.span) return true;
      drop(c);
      return false;
    });
    for (const c of [...gone, ...cards]) {
      const { body, i } = c;
      // A card that has left its page stays where its link last was.
      if (!gone.includes(c)) {
        if (!c.link?.isConnected) c.link = document.getElementById(slot(c.face.slug));
        c.rect = c.link?.getBoundingClientRect();
      }
      const { rect } = c;
      if (rect) body.fit(rect.width * renderer.getPixelRatio() * (1 + growth));
      // How far down the canvas the card is.
      const y = (rect?.y ?? 0) + reach;
      body.group.visible = rect !== undefined && y + rect.height > -80 && y < dims.y + 80;
      if (rect === undefined || !body.group.visible) {
        // The page has not put the card's link in yet. Look again next frame.
        if (rect === undefined) dirty = true;
        continue;
      }
      body.center.set(rect.x + rect.width / 2 - dims.x / 2, dims.y / 2 - y - rect.height / 2);
      body.box.set(rect.width * 0.5, rect.height * 0.5);
      // Between pages: how far along its way the card is, and what that does to where it is drawn.
      let sunk = 0,
        size = 1,
        tip = 0,
        shown = 1;
      if (c.pass !== undefined && still) c.pass = undefined;
      if (c.pass !== undefined) {
        const { how, out, from, span } = c.pass;
        const p = unit((now - from) / span);
        if (!out && now < from) shown = 0;
        else if (how === "depth") {
          const e = out ? p * p : 1 - settle(p);
          size = 1 - 0.22 * e;
          sunk = 18 * e;
          tip = 0.3 * e;
          shown = out ? 1 - e : unit(p * 2.5);
          if (!c.pass.wet && (out ? p > 0.5 : true)) answer(c, false);
          c.pass.wet ||= out ? p > 0.5 : true;
        } else {
          // The card a game opens out of comes up to meet it. Coming back, it lands and settles.
          size = out ? 1 + growth * (1 - (1 - p) ** 2) : 1 + 0.12 * (1 - settle(p));
          shown = out ? 1 - p : 1;
          if (!out && !c.pass.wet && p > 0.3) answer(c, (c.pass.wet = true));
        }
        if (!out && p >= 1) c.pass = undefined;
        dirty = true;
      }
      body.fade(shown);
      const over = hover === c && !active,
        grip = c.drag && c.moved,
        held = c.drag && !c.moved;
      // The card is lit under the pointer, while it is held, and when the keyboard is on it.
      const glow = over || c.drag || c.link?.matches(":focus-visible") ? 1 : 0;
      c.lit += (glow - c.lit) * (still ? 1 : 1 - Math.pow(0.7, dt));
      c.press += ((held ? 1 : 0) - c.press) * (still ? 1 : 1 - Math.pow(held ? 0.4 : 0.72, dt));
      if (!rest && Math.abs(glow - c.lit) > 0.002) dirty = true;
      body.lit.value = c.lit;
      body.press.value = c.press;
      const clamp = (x: number) => T.MathUtils.clamp(x, -1, 1);
      const tx = grip
        ? clamp((pointer.x - start.x) / body.box.x) * 0.81
        : over
          ? clamp((pointer.x - body.center.x) / body.box.x) * 0.27
          : Math.sin(tide * 91e-5 + i * 2) * 0.055;
      const ty = grip
        ? clamp((pointer.y - start.y) / body.box.y) * 0.63
        : over
          ? clamp((pointer.y - body.center.y) / body.box.y) * 0.24
          : Math.cos(tide * 112e-5 + i) * 0.048;
      const damp = Math.pow(grip ? 0.57 : 0.71, dt);
      c.vy = c.vy * damp + (c.target + tx - c.yaw) * 0.069 * dt;
      c.vp = c.vp * damp + (-ty - c.pitch) * 0.071 * dt;
      c.yaw += c.vy * dt;
      c.pitch += c.vp * dt;
      if (still) {
        c.yaw = c.target;
        c.pitch = c.vy = c.vp = 0;
      }
      body.group.rotation.set(c.pitch + tip, c.yaw, still ? 0 : i % 2 ? 0.023 : -0.023, "YXZ");
      // Under the pointer the card rises toward it. Pressed, it is pushed down toward the silver.
      body.group.position.set(
        body.center.x,
        body.center.y - sunk + (still ? 0 : Math.sin(tide * 14e-4 + i) * 3),
        still ? 0 : grip ? 18 : 20 * c.lit - 44 * c.press,
      );
      body.group.renderOrder = body.group.position.z;
      body.group.scale.setScalar((rect.width / 400) * size);
      body.pixel.value = 1 / (renderer.getPixelRatio() * body.group.scale.x || 1);
    }
    if (opening) {
      const { c, link } = opening;
      // The game opens at the end of the swing, while the card is still moving a little, so the
      // front is seen and nothing stands still. A card that has gone out of sight, or was laid
      // out afresh, has no turn left to show.
      const turning =
        cards.includes(c) &&
        c.body.group.visible &&
        (Math.abs(c.yaw - c.target) > FACING || Math.abs(c.vy) > 0.06);
      if (!turning) {
        opening = undefined;
        link.click();
      }
    }
    renderer.setRenderTarget(reflection);
    renderer.clear();
    renderer.render(scene, underside);
    renderer.setRenderTarget(null);
    water.run(still ? 0 : dt);
    renderer.clearDepth();
    renderer.setScissor(0, 0, dims.x, dims.y - reach);
    renderer.setScissorTest(reach > 0);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    if (now > busy && send()) dirty = true;
    if (!drawn) {
      drawn = true;
      report.live();
    }
  }
  id = requestAnimationFrame(frame);
  function stop() {
    cancelAnimationFrame(id);
    obs.disconnect();
    ctrl.abort();
  }
  // Without its drawing context the canvas goes blank, so the plain cards come back.
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      stop();
      report.lost();
    },
    { once: true },
  );
  return {
    /** The page changed: other cards, another turn of one, or a reading page in front. */
    set(next: Table) {
      const same =
        next.cards.length === table.cards.length &&
        next.cards.every((face, i) => JSON.stringify(face) === JSON.stringify(table.cards[i]));
      table = next;
      if (same) {
        for (const c of cards) c.target = target(c.face);
      } else {
        cancel();
        opening = undefined;
        deal(underway());
      }
      dirty = true;
    },
    dispose() {
      stop();
      [...gone, ...cards].forEach(drop);
      spare.forEach((body) => body.dispose());
      pictures.dispose();
      water.dispose();
      reflection.dispose();
      renderer.dispose();
    },
  };
}
