import { expect, it } from "vite-plus/test";
import { version } from "../../package.json";
import changelog from "./changelog.json";

const minor = (release: string): string => release.split(".", 2).join(".");

it("tells the player about the latest change to how the game plays", () => {
  expect(minor(changelog[0]!.version)).toBe(minor(version));
});
