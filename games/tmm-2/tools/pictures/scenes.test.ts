import { expect, test } from "vite-plus/test";
import { deserialize } from "../../src/economy/save.ts";
import { SCENES } from "./scenes.ts";
import type { Scene } from "./scenes.ts";

/** The game drops what it does not know from a save, and says nothing. A scene would then show something else. */
test("the game takes the save of every scene as it was staged", () => {
  for (const [id, { save }] of Object.entries<Scene>(SCENES)) {
    if (save) {
      const read = deserialize(JSON.stringify({ version: 1, savedAt: 0, state: save }));
      expect(read?.state, id).toMatchObject(structuredClone(save));
    }
  }
});
