import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Face } from "./face.ts";

/** What the pool reports back to the page. */
export const PoolEvent = UiSchema.TaggedEnum({
  /** Its first frame is on screen, so the plain cards can go. */
  Started: {},
  /** It cannot draw (no WebGL, or the browser took the context away), so the plain cards stay. */
  Stopped: {},
  /** The visitor flicked a card over: -1 to the left, 1 to the right. */
  Flicked: { slug: Schema.String, by: Schema.Number },
});
export type PoolEvent = typeof PoolEvent.Type;

/**
 * Draws the liquid silver and the foil cards on a canvas, for as long as the canvas lives.
 *
 * Three.js and the shaders are their own chunk, fetched the first time a page with cards is in
 * front. A visitor who lands on an article never downloads them: reading pages show a still
 * picture of the pool until then.
 */
export const Pool = Mount.makeStream(
  "Pool",
  {
    args: {
      cards: Schema.Array(Face),
      turns: Schema.Record(Schema.String, Schema.Number),
      quiet: Schema.Boolean,
    },
  },
  (canvas: HTMLCanvasElement, args, changes) =>
    Stream.callback<PoolEvent>(
      Effect.fnUntraced(function* (queue) {
        let table = args;
        let scene: ReturnType<typeof import("./table.ts").pool> | undefined;
        let state: "idle" | "loading" | "running" | "closed" = "idle";
        const start = () => {
          state = "loading";
          // Without WebGL 2 there is nothing to draw with, so the chunk is not fetched at all.
          if (document.createElement("canvas").getContext("webgl2") === null) {
            Queue.offerUnsafe(queue, PoolEvent.Stopped());
            return;
          }
          import("./table.ts")
            .then(({ pool }) => {
              if (state === "closed") return;
              scene = pool(canvas, {
                live: () => Queue.offerUnsafe(queue, PoolEvent.Started()),
                lost: () => Queue.offerUnsafe(queue, PoolEvent.Stopped()),
                flick: (slug, by) => Queue.offerUnsafe(queue, PoolEvent.Flicked({ slug, by })),
              });
              state = "running";
              scene.set(table);
            })
            .catch((error: unknown) => {
              // oxlint-disable-next-line no-console
              console.warn("The liquid could not start, so the page stays still.", error);
              Queue.offerUnsafe(queue, PoolEvent.Stopped());
            });
        };
        const set = (next: typeof args) => {
          table = next;
          if (state === "running") scene?.set(next);
          else if (state === "idle" && !next.quiet) start();
        };
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            state = "closed";
            scene?.dispose();
          }),
        );
        set(args);
        yield* Stream.runForEach(changes, (next) => Effect.sync(() => set(next))).pipe(
          Effect.forkScoped,
        );
      }),
    ),
);
