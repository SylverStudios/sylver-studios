/** How long everything that comes round takes to come round again, by era. */
import "./globals.ts";
const { ERAS } = await import("../src/economy/eras.ts");
const { readBank, trumpQuotes } = await import("../src/content/news.ts");
const { visitorsIn } = await import("../src/mechanics/visitors/visitors.ts");
const { VOICE_LINES } = await import("../src/audio/lines.ts");
const { TEMPO, barSeconds } = await import("../src/audio/music.ts");
const posts = (await import("../src/mechanics/posting/posts.json")).default;
const xml = await Bun.file("public/fonts/title.xml").text();
const adv = new Map([...xml.matchAll(/id="(\d+)"[^>]*xadvance="(-?\d+)"/g)].map((m) => [+m[1]!, +m[2]!]));
const size = +(/<info[^>]*size="(\d+)"/.exec(xml)?.[1] ?? 0);
const wide = (s: string) => [...s].reduce((a, c) => a + (adv.get(c.codePointAt(0)!) ?? adv.get(c.toUpperCase().codePointAt(0)!) ?? 8), 0);
const bank = readBank(JSON.parse(await Bun.file("public/content/news-bank.json").text()));
const pool = (l: any, i: number) => l.clips.length + ERAS.slice(0, i + 1).reduce((a: number, e: any) => a + (l.eras?.[e.id]?.length ?? 0), 0);
console.log("font size", size);
console.table(ERAS.map(({ id }: any, i: number) => {
  const lines = trumpQuotes(bank, id); const px = lines.reduce((a, l) => a + wide(l) + 46, 0);
  const v = visitorsIn(id).length; const w = v < 8 ? 137.5 : 85; const t = (TEMPO as any)[id];
  const L: any = VOICE_LINES;
  return { era: id, ticker: lines.length, tickerMin: +(px / 52 / 60).toFixed(1), visitors: v, visitorsMin: +((v * (w + 8)) / 60).toFixed(1), posts: posts.filter((p) => p.era === id).length, click: pool(L.click, i), idle: pool(L.idle, i), idleMin: +((pool(L.idle, i) * 80) / 60).toFixed(1), buy: pool(L.buy, i), loop: +(t.bars * barSeconds(t.bpm)).toFixed(0) };
}));
