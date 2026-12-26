// The pool of liquid silver with the games hovering over it as foil cards. Each card is drawn
// where its link sits in the page, so the links keep the layout, the keyboard and the click.
// Ported from the design's table.ts; what changed is that the cards come from the page's Model
// and the pool outlives a change of page.
import * as T from "three";
import { bath, LIQUID } from "./bath.ts";
import { object3d } from "./card.ts";
import { type Face, slot } from "./face.ts";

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
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  const { extensions } = renderer;
  if (!extensions.has("EXT_color_buffer_float") && !extensions.has("EXT_color_buffer_half_float")) {
    renderer.dispose();
    throw new Error("This browser cannot draw into the textures the liquid needs.");
  }
  renderer.autoClear = false;
  const dims = new T.Vector2(),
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
  let water: ReturnType<typeof bath>,
    dirty = true;
  let table: Table = { cards: [], turns: {}, quiet: true };
  const target = (face: Face) => (table.turns[face.slug] ?? 0) * Math.PI;
  function build(face: Face, i: number) {
    const body = object3d(water.u, () => (dirty = true), face);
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
    };
  }
  type Item = ReturnType<typeof build>;
  let cards: Array<Item> = [];
  const light = new T.DirectionalLight(16777215, 2.4);
  light.position.set(-2, 4, 5);
  scene.add(light, new T.AmbientLight(16777215, 1.6));
  function deal() {
    for (const c of cards) {
      scene.remove(c.body.group);
      c.body.dispose();
    }
    cards = table.cards.map(build);
    dirty = true;
  }
  // On a screen with more than 2 pixels to a CSS pixel, which is a phone, the cards are drawn at
  // the screen's own pixels, up to this many, so their lines and lettering are not stretched. The
  // liquid keeps to its own, lower number (see bath.ts), and so does everything on other screens,
  // where the stretch is slight and a laptop has no frame time to spare for more.
  let finest = 3;
  let shownAt = 0,
    counted = 0,
    late = 0,
    strikes = 0;
  // A device that drops a quarter of its frames at its screen's own pixels goes back to the
  // liquid's number, where the cards are softer but as smooth. It is judged over 120 frames at
  // a time and has to fail twice running, so a busy moment while the page loads does not count.
  function pace(gap: number) {
    if (renderer.getPixelRatio() <= LIQUID) return;
    counted++;
    if (gap > 21) late++;
    if (counted < 120) return;
    strikes = late > 30 ? strikes + 1 : 0;
    counted = late = 0;
    if (strikes < 2) return;
    finest = LIQUID;
    renderer.setPixelRatio(finest);
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, devicePixelRatio > 2 ? finest : LIQUID));
    dims.set(canvas.clientWidth, canvas.clientHeight);
    camera.position.z = Math.max(1380, dims.y * 1.8);
    camera.fov = (Math.atan((dims.y * 0.5) / camera.position.z) * 360) / Math.PI;
    camera.aspect = dims.x / dims.y;
    camera.near = 100;
    camera.far = camera.position.z + 1100;
    camera.updateProjectionMatrix();
    renderer.setSize(dims.x, dims.y, false);
    reflection.setSize(Math.round(dims.x * 0.55), Math.round(dims.y * 0.55));
    underside.copy(camera);
    underside.position.z *= -1;
    underside.lookAt(0, 0, 0);
    water?.dispose();
    water = bath(renderer, dims, box, reflection.texture);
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
    id = 0;
  let grab: Item | undefined,
    hover: Item | undefined,
    blocked = false,
    drawn = false;
  const ctrl = new AbortController(),
    signal = ctrl.signal;
  const aside = (e: Event) =>
    table.quiet || (e.target instanceof Element && e.target.closest("header") !== null);
  function locate(e: PointerEvent) {
    pointer.set(e.clientX - dims.x * 0.5, dims.y * 0.5 - e.clientY);
    ray.setFromCamera(pointer.clone().divide(dims).multiplyScalar(2), camera);
    hover = cards.find(
      (c) =>
        (e.target instanceof Node && c.link?.contains(e.target)) ||
        (c.body.group.visible && ray.intersectObjects(c.body.faces).length > 0),
    );
  }
  function splash() {
    if (reduced.matches) return;
    water.u.at.value.copy(pointer);
    water.u.hit.value = 1;
    water.u.origin.value.copy(pointer);
    water.u.age.value = 0;
    water.u.hue.value = (water.u.hue.value + 1) % 4;
  }
  function cancel() {
    if (grab) grab.drag = false;
    grab = hover = undefined;
    active = within = false;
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
    },
    { signal },
  );
  window.addEventListener(
    "click",
    (e) => {
      const link = e.target instanceof Element ? e.target.closest(".slot") : null;
      if (!link) return;
      // A drag that turned a card is not a click on its link.
      if (blocked && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // The game's page opens from where its card was.
      const r = link.getBoundingClientRect(),
        page = document.documentElement.style;
      page.setProperty("--fromX", `${r.x + r.width / 2}px`);
      page.setProperty("--fromY", `${r.y + r.height / 2}px`);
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
  function frame(now: number) {
    id = requestAnimationFrame(frame);
    const still = reduced.matches || table.quiet;
    const dt = Math.min(1.65, (now - previousFrame) * 0.06);
    previousFrame = now;
    if (!still && shownAt > 0) pace(now - shownAt);
    shownAt = still ? 0 : now;
    if (still && !dirty) return;
    if (!still && active && pendingSplash && !blocked && now - down >= 350) {
      splash();
      pendingSplash = false;
    }
    dirty = false;
    for (const c of cards) {
      const { body, i } = c;
      if (!c.link?.isConnected) c.link = document.getElementById(slot(c.face.slug));
      const rect = c.link?.getBoundingClientRect();
      body.group.visible = rect !== undefined && rect.bottom > -80 && rect.y < dims.y + 80;
      if (rect === undefined || !body.group.visible) {
        // The page has not put the card's link in yet. Look again next frame.
        if (rect === undefined) dirty = true;
        continue;
      }
      body.center.set(rect.x + rect.width / 2 - dims.x / 2, dims.y / 2 - rect.y - rect.height / 2);
      body.box.set(rect.width * 0.5, rect.height * 0.5);
      const over = hover === c && !active,
        grip = c.drag && c.moved;
      const clamp = (x: number) => T.MathUtils.clamp(x, -1, 1);
      const tx = grip
        ? clamp((pointer.x - start.x) / body.box.x) * 0.81
        : over
          ? clamp((pointer.x - body.center.x) / body.box.x) * 0.27
          : Math.sin(now * 91e-5 + i * 2) * 0.055;
      const ty = grip
        ? clamp((pointer.y - start.y) / body.box.y) * 0.63
        : over
          ? clamp((pointer.y - body.center.y) / body.box.y) * 0.24
          : Math.cos(now * 112e-5 + i) * 0.048;
      const damp = Math.pow(grip ? 0.57 : 0.71, dt);
      c.vy = c.vy * damp + (c.target + tx - c.yaw) * 0.069 * dt;
      c.vp = c.vp * damp + (-ty - c.pitch) * 0.071 * dt;
      c.yaw += c.vy * dt;
      c.pitch += c.vp * dt;
      if (still) {
        c.yaw = c.target;
        c.pitch = c.vy = c.vp = 0;
      }
      body.group.rotation.set(c.pitch, c.yaw, still ? 0 : i % 2 ? 0.023 : -0.023, "YXZ");
      body.group.position.set(
        body.center.x,
        body.center.y + (still ? 0 : Math.sin(now * 14e-4 + i) * 3),
        still ? 0 : grip ? 18 : over ? 9 : 0,
      );
      body.group.scale.setScalar(rect.width / 400);
    }
    renderer.setRenderTarget(reflection);
    renderer.clear();
    renderer.render(scene, underside);
    renderer.setRenderTarget(null);
    water.run(still ? 0 : dt);
    renderer.clearDepth();
    renderer.render(scene, camera);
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
        deal();
      }
      dirty = true;
    },
    dispose() {
      stop();
      cards.forEach((c) => c.body.dispose());
      water.dispose();
      reflection.dispose();
      renderer.dispose();
    },
  };
}
