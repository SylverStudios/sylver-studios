import { describe, expect, it } from "vite-plus/test";
import draftSrc from "./DraftScene.ts?raw";

function method(name: string): string {
  const start = draftSrc.indexOf(`  private ${name}(`);
  const end = draftSrc.indexOf("\n  }\n", start);
  return start < 0 || end < 0 ? "" : draftSrc.slice(start, end);
}

describe("draft rows laid out again", () => {
  it("a banish lays the resulting row out through the same growth, drop and fit as a deal", () => {
    const banish = method("banishCard");
    expect(banish.length).toBeGreaterThan(0);
    expect(banish).toContain("this.reflowRow(");
    expect(banish).not.toContain("this.geometry(");
    expect(banish).not.toContain("this.makeCard(");
    const reflow = method("reflowRow");
    expect(reflow).toContain("this.rowGeometry(");
    expect(reflow).toContain("this.placeChrome()");
    expect(reflow).toContain("this.view?.fit(true)");
    expect(method("placeCards")).toContain("this.rowGeometry(");
  });

  it("a card kept through a reflow answers taps at its current place in the row", () => {
    expect(draftSrc).toContain("this.pick(this.cards.indexOf(card))");
    expect(draftSrc).not.toContain("() => this.pick(i)");
  });

  it("a card kept through a banish with no replacement takes hover focus at its current place in the row", () => {
    expect(draftSrc).toContain(
      'root.on("pointerover", () => this.setFocus(this.cards.indexOf(card)))',
    );
    expect(draftSrc).not.toContain("() => this.setFocus(i)");
  });

  it("the header counts the row a banish leaves", () => {
    expect(method("banishCard")).toContain("this.header?.sub.setText(this.subText(defs.length))");
    expect(draftSrc.match(/pick 1 of \$\{n\}/g)?.length).toBe(1);
  });
});
