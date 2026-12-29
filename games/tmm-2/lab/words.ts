/** bun lab/words.ts <variant> <seeds>: how many words reach the player in each era, and how fast. */
import { setup } from "./setup.ts";
const [, , name = "today", n = "10"] = process.argv;
const P = await setup(name);
const { reading } = await import("../src/mechanics/reading/model.ts");
const { readingOf } = await import("../src/mechanics/reading/readings.ts");
const { momentOf } = await import("../src/mechanics/reading/moments.ts");
const { dilemmaOf, withYears } = await import("../src/mechanics/works/dilemmas.ts");
const { works, isHeld } = await import("../src/mechanics/works/model.ts");
const { thingOf } = await import("../src/mechanics/works/things.ts");
const { upgradeFor } = await import("../src/mechanics/works/upgrades.ts");
const { PEOPLE, person } = await import("../src/economy/cronies.ts");
const { eraIndex, ERAS } = await import("../src/economy/eras.ts");
const { isHere } = await import("../src/economy/economy.ts");
const { TRANSITIONS } = await import("../src/content/story.ts");
const { readBank, trumpQuotes } = await import("../src/content/news.ts");
const count = (s: string | undefined) => (s ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const partsOf = (r: any) => count(r.title) + count(r.note) + r.parts.reduce((a: number, p: any) => a + count(p.head) + count(p.text), 0);
const KINDS = ["cards", "stories", "moments", "intros", "posts", "upgrades", "curtain"] as const;
const era6 = () => Array.from({ length: 6 }, () => Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<string, number>);
const sum = era6(); const mins = [0, 0, 0, 0, 0, 0]; const items = Array.from({ length: 6 }, () => ({ cards: 0, moments: 0 }));
const kindTotals: any = {};
const N = Number(n);
for (let seed = 1; seed <= N; seed++) {
  let told = 0; let cards = new Set<string>(); let ups = 0; let met = new Set<string>();
  const sim = P.carryOn(P.begin(seed), P.SHREWD, P.HAND, { step: (st: any) => {
    const i = eraIndex(st.era); const s = sum[i]!;
    const r = reading.of(st);
    for (const item of r.news) if (item.n > told) {
      const kind = item.id.split("/")[0]!;
      const words = momentOf(st, item); const story = readingOf(item);
      if (words) { s.moments! += count(words.name) + count(words.words); items[i]!.moments++; }
      if (story) { s.stories! += partsOf(story); (kindTotals[kind] ??= [0,0,0,0,0,0])[i] += partsOf(story); }
    }
    told = r.told;
    const w = works.of(st);
    if (w.open?.said && !cards.has(w.open.thing)) {
      cards.add(w.open.thing); const d: any = dilemmaOf(w.open.thing)!; const o = d.answers[w.open.said.answer].outcomes[w.open.said.outcome];
      s.cards! += count(d.heading) + count(withYears(d, d.text)) + d.answers.reduce((a: number, x: any) => a + count(x.says) + 3, 0) + count(o.stamp) + count(o.result) + count(withYears(d, d.after)) + count(d.byline);
      items[i]!.cards++;
    }
    if (w.upgraded.length > ups) { for (const id of w.upgraded.slice(ups)) s.upgrades! += count(upgradeFor(id)!.name) + count(upgradeFor(id)!.text); ups = w.upgraded.length; }
    for (const def of PEOPLE) if (def.intro && !met.has(def.id) && isHere(st, def)) { met.add(def.id); s.intros! += count(def.name) + count(def.intro.text) + 3; }
    return false;
  } });
  for (const id of works.of(sim.state).done) if (dilemmaOf(id)) { const t: any = thingOf(id); sum[eraIndex(t.era)]!.stories! += count(t.name) + count(t.text); }
  for (const id of (sim.state.mechanics.posting as any).seen) { const p = (await import("../src/mechanics/posting/posts.json")).default.find((x: any) => x.url === id)!; sum[eraIndex(p.era as any)]!.posts! += count(p.text); }
  P.erasOf(sim).forEach((m: number, i: number) => (mins[i]! += m));
}
ERAS.forEach(({ id }: any, i: number) => { const t: any = (TRANSITIONS as any)[id]; if (t) sum[i]!.curtain = (count(t.quote) + count(t.where) + count(t.fact.text)) * N; });
const bank = readBank(JSON.parse(await Bun.file("public/content/news-bank.json").text()));
const rows = ERAS.map(({ id }: any, i: number) => {
  const by = Object.fromEntries(KINDS.map((k) => [k, Math.round(sum[i]![k]! / N)]));
  const total = KINDS.reduce((a, k) => a + sum[i]![k]! / N, 0); const min = mins[i]! / N;
  const lines = trumpQuotes(bank, id); const chars = lines.reduce((a, l) => a + l.length, 0);
  return { era: id, minutes: +min.toFixed(1), ...by, total: Math.round(total), perMin: Math.round(total / min), cardsN: items[i]!.cards / N, momentsN: items[i]!.moments / N, tickerLines: lines.length, tickerWords: lines.reduce((a, l) => a + count(l), 0), tickerChars: chars };
});
console.table(rows);
console.log(Object.fromEntries(Object.entries(kindTotals).map(([k, v]: any) => [k, v.map((x: number) => Math.round(x / N))])));
await Bun.write(`lab/out/words-${name}.json`, JSON.stringify({ rows, kindTotals, seeds: N }));
