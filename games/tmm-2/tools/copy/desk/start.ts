import "./hook.ts";

// Everything that the game says asks the hook, so none of the game may load before it.
await import("./stage.ts");
