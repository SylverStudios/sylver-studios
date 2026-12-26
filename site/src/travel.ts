// The moves between pages. Every change of page is one of four moves, chosen by the two pages
// alone, so that going back is always the way in played backward:
//
// - deal: between the two pages of cards, the cards leave to one side and the others come from
//   the other, in the order of the navigation.
// - depth: between cards and a panel, the cards sink into the silver as the panel rises out of
//   it, and the other way about.
// - nest: a page that is reached from inside another grows out of whatever led to it (a card, a
//   row of a list, a tag) and closes back into it.
// - turn: between two pages of a kind, such as one article and the next, the panels pass
//   sideways.
//
// The new page is in place from the first frame, with its address, scroll and focus. What moves
// over it is a copy of the page left (a ghost), which takes no input, and in the pool the cards
// of the page left. So a second click lands on the real page, wherever the move has got to.
//
// Effect UI asks the document for a view transition when the route changes (see App.ts). The
// browser's own would stop the pool and the clicks while it runs, so this answers in its place.
// Effect UI does not ask at all when motion is reduced, or when the browser has already moved the
// page itself, as an iPhone does for a swipe back: the page then changes at once.
import { Option } from "effect";
import { AppRoute } from "./routes.ts";

/** What the pool is told of a move, so that the cards take part in it. */
export interface Move {
  /** The cards pass sideways (deal), or sink into the silver and rise out of it (depth). */
  readonly cards: "deal" | "depth";
  /** For a deal, the side the new cards come from: 1 for the right, -1 for the left. */
  readonly dir: number;
  /** The game whose page is opening out of its card or closing back into it. */
  readonly slug: string | undefined;
  readonly at: number;
}

let move: Move | undefined;

/** The move that has just begun, if there is one. The pool asks when its cards change. */
export const underway = (): Move | undefined =>
  move !== undefined && performance.now() - move.at < 400 ? move : undefined;

interface Place {
  readonly path: string;
  readonly hash: string;
  readonly surface: "cards" | "paper" | "console";
  /** How far inside the site the page is: a page grows out of one of a lower rank. */
  readonly rank: number;
  /** The place among pages of the same rank, left to right. */
  readonly order: string;
  /** The game, on a game's page. */
  readonly slug: string | undefined;
}

const place = (path: string, hash: string): Place => {
  const route = Option.getOrUndefined(AppRoute.parse(path));
  const at = (surface: Place["surface"], rank: number, order = path, slug?: string): Place => ({
    path,
    hash,
    surface,
    rank,
    order,
    slug,
  });
  switch (route?._tag) {
    case "Home":
    case "Games":
      return at("cards", 0, "0");
    case "GameArchive":
      return at("cards", 0, "1");
    case "Game":
    case "ArchiveGame":
      return at("console", 4, path, route.params.slug);
    case "Blog":
      return at("paper", 0, "2");
    case "Tags":
    case "About":
      return at("paper", 1);
    case "Person":
      return at("paper", 2);
    case "Article": {
      const { year, month, day, slug } = route.params;
      return at("paper", 3, `${year}${month}${day}${slug}`);
    }
    default:
      return at("paper", 5);
  }
};

type Plan =
  | { readonly kind: "none" }
  | { readonly kind: "deal" | "turn"; readonly dir: number }
  | { readonly kind: "depth" | "nest"; readonly into: boolean };

const between = (from: Place, to: Place): Plan => {
  const cards = [from, to].filter((page) => page.surface === "cards").length;
  if (from.path === to.path || (cards === 2 && from.order === to.order)) return { kind: "none" };
  if (cards === 2) return { kind: "deal", dir: to.order > from.order ? 1 : -1 };
  if (cards === 1) {
    const other = from.surface === "cards" ? to : from;
    return { kind: other.surface === "console" ? "nest" : "depth", into: other === to };
  }
  if (from.rank !== to.rank) return { kind: "nest", into: to.rank > from.rank };
  return { kind: "turn", dir: to.order > from.order ? 1 : -1 };
};

// The curve of a page arriving is the one the game's page has always opened with: away at once,
// then a long settle. A page leaving starts as promptly and lands softly.
const ARRIVE = "cubic-bezier(.18,.86,.19,1)";
const LEAVE = "cubic-bezier(.35,.25,.15,1)";
const SUNK = { opacity: 0, transform: "translateY(34px) scale(.955)" };
const BEHIND = { opacity: 0, transform: "scale(.975)" };
const WHOLE = "inset(-80px round 30px)";

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

const inView = (box: Box) =>
  box.width > 0 &&
  box.top < innerHeight &&
  box.top + box.height > 0 &&
  box.left < innerWidth &&
  box.left + box.width > 0;

let followed: { readonly link: Element; readonly at: number } | undefined;

/** The link on a page that leads to another page: the one just followed, or the first in view. */
const linkTo = (page: Element, to: Place): Box | undefined => {
  const links = [...page.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(
    (link) => link.origin === location.origin && link.pathname === to.path,
  );
  const clicked = links.find(
    (link) => link === followed?.link && performance.now() - followed.at < 1000,
  );
  const tagged = links.filter((link) => link.hash === to.hash);
  for (const link of [clicked, ...tagged, ...links]) {
    // A link around a floated picture has no box of its own.
    const box = (
      link?.getClientRects().length ? link : link?.firstElementChild
    )?.getBoundingClientRect();
    if (box !== undefined && inView(box)) return box;
  }
  return undefined;
};

/**
 * How a panel is folded down to the thing it grows out of: the part of it that shows, and how
 * that part is laid over the thing. A game is carried to where it came from and scaled to it, as
 * a card becomes its game. A page of text opens in place, from the row or the tag outward.
 */
const fold = (panel: Box, origin: Box, carried: boolean) => {
  const within =
    origin.left >= panel.left - 1 && origin.left + origin.width <= panel.left + panel.width + 1;
  if (!carried && within) {
    const top = Math.max(0, Math.min(origin.top - panel.top, panel.height - origin.height));
    return {
      clipPath: `inset(${top}px ${panel.left + panel.width - origin.left - origin.width}px calc(100% - ${top + origin.height}px) ${origin.left - panel.left}px round 16px)`,
      transform: "none",
      transformOrigin: "50% 50%",
    };
  }
  const top = Math.max(panel.top, 0),
    bottom = Math.min(panel.top + panel.height, innerHeight);
  const height = Math.min(
    (bottom - top) * 0.9,
    (panel.width * 0.92 * origin.height) / origin.width,
  );
  const width = (height * origin.width) / origin.height;
  const x = panel.width / 2,
    y = (top + bottom) / 2 - panel.top;
  return {
    clipPath: `inset(${y - height / 2}px ${x - width / 2}px calc(100% - ${y + height / 2}px) ${x - width / 2}px round ${(26 * width) / origin.width}px)`,
    transform: `translate(${origin.left + origin.width / 2 - panel.left - x}px,${origin.top + origin.height / 2 - panel.top - y}px) scale(${origin.width / width})`,
    transformOrigin: `${x}px ${y}px`,
  };
};

let moving = 0;

/** Plays one part of a move. While any part is playing the page says so, and a game takes no press. */
const play = (
  node: Element,
  frames: Array<Keyframe>,
  duration: number,
  easing: string,
  after?: () => void,
) => {
  const root = document.documentElement;
  root.toggleAttribute("data-moving", ++moving > 0);
  const animation = node.animate(frames, { duration, easing, fill: "both" });
  const end = () => {
    root.toggleAttribute("data-moving", --moving > 0);
    after?.();
    animation.cancel();
  };
  animation.finished.then(end, end);
};

/**
 * Leaves a copy of the page that is about to go, where it stood and as it looked, for the move to
 * carry off. The copy takes no input and runs nothing: a frame in it is left empty, so a game
 * stops the moment its page is left.
 */
const ghost = (page: HTMLElement, over: boolean, shot: HTMLCanvasElement | undefined) => {
  const layer = document.querySelector(".ghosts");
  if (layer === null || page.classList.contains("shelf")) return undefined;
  const { opacity, transform, clipPath } = getComputedStyle(page);
  // What follows the scroll is not part of a move: it tucks a panel away under an iPhone's
  // status bar (styles.css), and the page that arrives may be this same element.
  for (const animation of page.getAnimations()) {
    if (animation.timeline instanceof DocumentTimeline) animation.cancel();
  }
  const box = page.getBoundingClientRect();
  const copy = page.cloneNode(true) as HTMLElement;
  for (const frame of copy.querySelectorAll("iframe")) {
    frame.removeAttribute("src");
    if (shot === undefined || !frame.matches(".monitor > iframe")) continue;
    shot.className = "still";
    shot.style.cssText = `${frame.style.cssText};${shot.style.cssText}`;
    frame.replaceWith(shot);
  }
  for (const named of copy.querySelectorAll("[id]")) named.removeAttribute("id");
  copy.inert = true;
  copy.classList.remove("arrive", "launch");
  Object.assign(copy.style, {
    position: "fixed",
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    minWidth: "0",
    maxWidth: "none",
    margin: "0",
    zIndex: over ? "2" : "0",
  });
  layer.append(copy);
  return {
    box,
    /** How the page looked, when it was itself in the middle of a move. */
    was: { opacity, transform, clipPath: clipPath === "none" ? WHOLE : clipPath },
    leave: (frame: Keyframe, duration: number, easing = LEAVE) =>
      play(copy, [{ opacity, transform }, frame], duration, easing, () => copy.remove()),
    copy,
  };
};

/** A game still behind a page of its own, loading say, is shown as that page's backdrop. */
const backdrop = (view: Window) => {
  let over = view.document.elementFromPoint(view.innerWidth / 2, view.innerHeight / 2);
  if (over === null || over.tagName === "CANVAS") return undefined;
  for (; over !== null; over = over.parentElement) {
    const { width, height } = over.getBoundingClientRect();
    if (width * height < 0.5 * view.innerWidth * view.innerHeight) continue;
    const {
      backgroundColor,
      backgroundImage,
      backgroundSize,
      backgroundPosition,
      backgroundRepeat,
    } = getComputedStyle(over);
    if (backgroundImage === "none" && /^(transparent|rgba\(.*, 0\))$/.test(backgroundColor))
      continue;
    const shot = document.createElement("canvas");
    Object.assign(shot.style, {
      backgroundColor,
      backgroundImage,
      backgroundSize,
      backgroundPosition,
      backgroundRepeat,
    });
    return shot;
  }
  return undefined;
};

/**
 * A picture of a game as it stands, for the copy of its page to show in place of the game. It is
 * taken inside the game's own next frame, after the game has drawn it, which is the one moment a
 * WebGL canvas can be read. A game that is not drawn on a canvas has no picture, and its frame is
 * left dark.
 */
const still = (frame: HTMLIFrameElement) =>
  new Promise<HTMLCanvasElement | undefined>((done) => {
    try {
      const view = frame.contentWindow;
      const behind = view === null ? undefined : backdrop(view);
      if (behind !== undefined) return done(behind);
      const drawn = [...(view?.document.querySelectorAll("canvas") ?? [])].filter(
        (canvas) => canvas.width > 0 && canvas.getClientRects().length > 0,
      );
      // A game drawn mostly as a page, with a small canvas in it, would be half a picture.
      const covered = drawn.reduce(
        (area, canvas) => area + canvas.clientWidth * canvas.clientHeight,
        0,
      );
      if (view === null || covered < 0.5 * view.innerWidth * view.innerHeight)
        return done(undefined);
      const late = setTimeout(done, 80);
      view.requestAnimationFrame(() => {
        clearTimeout(late);
        try {
          const shot = document.createElement("canvas");
          const scale = Math.min(devicePixelRatio, 2);
          shot.width = view.innerWidth * scale;
          shot.height = view.innerHeight * scale;
          const g = shot.getContext("2d")!;
          g.scale(scale, scale);
          g.fillStyle = getComputedStyle(view.document.body).backgroundColor;
          g.fillRect(0, 0, view.innerWidth, view.innerHeight);
          for (const canvas of drawn) {
            const { left, top, width, height } = canvas.getBoundingClientRect();
            g.drawImage(canvas, left, top, width, height);
          }
          done(shot);
        } catch {
          done(undefined);
        }
      });
    } catch {
      done(undefined);
    }
  });

/** Where each page of cards was scrolled to when a game was opened from it. */
const scrolled = new Map<string, number>();
let popped = 0;
let last = { path: location.pathname, hash: location.hash };

const travel = (update: () => void) => {
  document.documentElement.classList.add("moved");
  const stage = document.querySelector<HTMLElement>(".stage");
  const old = stage?.querySelector<HTMLElement>(":scope > main");
  const before = stage?.dataset["at"] ?? last.path;
  const from = place(before, before === last.path ? last.hash : "");
  const to = place(location.pathname, location.hash);
  last = to;
  const plan = between(from, to);
  if (stage === null || stage === undefined || old === null || old === undefined) return update();
  if (plan.kind === "none") return update();
  const game = [from, to].find((page) => page.surface === "console");
  const carried = game !== undefined && plan.kind === "nest";
  const back = performance.now() - popped < 200;

  const arrive = (left: ReturnType<typeof ghost>, source: Box | undefined) => {
    const page = stage.querySelector<HTMLElement>(":scope > main");
    if (page === null) return left?.copy.remove();
    // A game left by the site's own way back returns its page of cards to where it was, as the
    // browser's Back does, or else to the game's card.
    if (carried && !plan.into && !back && to.surface === "cards") {
      const y = scrolled.get(to.path);
      const card = page.querySelector(`a[href="${from.path}"]`)?.getBoundingClientRect();
      if (y !== undefined) scrollTo(0, y);
      else if (card !== undefined && (card.top < 0 || card.bottom > innerHeight)) {
        scrollBy(0, card.top + card.height / 2 - innerHeight / 2);
      }
    }
    const panel = page.getBoundingClientRect();
    switch (plan.kind) {
      case "deal":
        return;
      case "depth":
        if (plan.into) play(page, [SUNK, {}], 460, ARRIVE);
        else left?.leave(SUNK, 300);
        return;
      case "turn": {
        const aside = (side: number) => ({ opacity: 0, transform: `translateX(${side * 9}%)` });
        play(page, [aside(plan.dir), {}], 400, ARRIVE);
        left?.leave(aside(-plan.dir), 280);
        return;
      }
      case "nest": {
        if (plan.into) {
          left?.leave(BEHIND, 360, ARRIVE);
          if (source === undefined) return play(page, [SUNK, {}], 460, ARRIVE);
          play(page, [fold(panel, source, carried), { clipPath: WHOLE }], 480, ARRIVE);
          play(page, [{ opacity: 0 }, {}], carried ? 200 : 140, "ease-out");
          return;
        }
        const target = linkTo(page, from);
        if (!page.classList.contains("shelf")) play(page, [BEHIND, {}], 400, ARRIVE);
        if (left === undefined) return;
        if (target === undefined) return left.leave(SUNK, 300);
        const folded = fold(left.box, target, carried);
        const { copy, was } = left;
        const start = {
          clipPath: was.clipPath,
          transform: was.transform,
          transformOrigin: folded.transformOrigin,
        };
        play(copy, [start, folded], 420, LEAVE, () => copy.remove());
        const { opacity } = was;
        play(copy, [{ opacity }, { opacity, offset: 0.5 }, { opacity: 0 }], 420, "linear");
        return;
      }
    }
  };

  const leave = (shot: HTMLCanvasElement | undefined) => {
    // Before the page changes: what the new one grows out of, and the copy that is left of this one.
    const source = plan.kind === "nest" && plan.into ? linkTo(old, to) : undefined;
    if (from.surface === "cards" && to.surface === "console") scrolled.set(from.path, scrollY);
    const over = plan.kind === "nest" ? !plan.into : plan.kind === "depth" && !plan.into;
    const left = ghost(old, over, shot);
    move = {
      cards: plan.kind === "deal" ? "deal" : "depth",
      dir: plan.kind === "deal" ? plan.dir : 0,
      slug: carried ? game.slug : undefined,
      at: performance.now(),
    };
    // Effect UI draws the new page a moment after it is told to. The rest waits for that, and
    // still runs before the browser has shown anything of it.
    const drawn = new MutationObserver(() => {
      if (stage.dataset["at"] === before) return;
      drawn.disconnect();
      clearTimeout(late);
      arrive(left, source);
    });
    const late = setTimeout(() => {
      drawn.disconnect();
      left?.copy.remove();
    }, 1000);
    drawn.observe(stage, { attributes: true, attributeFilter: ["data-at"] });
    update();
  };

  // A game's page is left a frame later than any other, with a picture of the game as it stood.
  const frame = old.querySelector<HTMLIFrameElement>(".monitor > iframe");
  if (frame === null) leave(undefined);
  else void still(frame).then(leave);
};

/** Has the site make its own moves between pages. Called once, before the page is hydrated. */
export const install = () => {
  addEventListener("popstate", () => (popped = performance.now()));
  addEventListener(
    "click",
    (event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link !== null) followed = { link, at: performance.now() };
    },
    { capture: true },
  );
  // A page opened by its address has its own arrival, in the stylesheet, and then no other.
  setTimeout(() => document.documentElement.classList.add("moved"), 700);
  const settled = Promise.resolve();
  document.startViewTransition = ((asked?: (() => void) | { update?: () => void }) => {
    travel(typeof asked === "function" ? asked : (asked?.update ?? (() => {})));
    return { ready: settled, finished: settled, updateCallbackDone: settled, skipTransition() {} };
  }) as unknown as typeof document.startViewTransition;
};
