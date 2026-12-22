/**
 * Lays out the story scrolls (src/lib/story.json) and photographs them for
 * make-strokes.py, which works out how each one gets painted and written.
 *
 * Per scroll, in reference/scrolls:
 *   <id>.png        picture, gold title and pale text
 *   <id>-bare.png   the same without lettering
 *   <id>.json       the written lines, top to bottom: [left, top, right, bottom], 0 to 1
 *
 * Run:  node scripts/make-scrolls.mjs && python scripts/make-strokes.py <id ...>
 * Needs Google Chrome.
 */
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const root = new URL("..", import.meta.url);
const story = JSON.parse(await readFile(new URL("src/lib/story.json", root), "utf8"));
const out = (name) => new URL(`reference/scrolls/${name}`, root);
const W = 1000;
const H = 1480;

const html = (s, picture) => `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@400;500&display=block">
<style>
  * { margin: 0; box-sizing: border-box; }
  body { width: ${W}px; height: ${H}px; background: #0a1124; padding: 76px; font-family: "Shippori Mincho"; color: #f1f3f7; }
  img { display: block; width: 848px; height: 530px; object-fit: cover; }
  .caption { font-size: 33px; line-height: 1.3; margin-top: 18px; color: #b4b9c3; }
  h1 { font-size: 72px; line-height: 1.08; font-weight: 500; letter-spacing: -.015em; margin-top: 56px; color: #ecca84; text-wrap: balance; }
  .text { font-size: 47px; line-height: 1.42; margin-top: 24px; text-wrap: pretty; }
  .bare p, .bare h1 { visibility: hidden; }
</style>
<img src="data:image/jpeg;base64,${picture}"><p class="caption">${s.caption}</p><h1>${s.title}</h1><p class="text">${s.text}</p>`;

const browser = await chromium.launch({ channel: "chrome" });
await Promise.all(story.map(async (s) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.2 });
  await page.setContent(html(s, (await readFile(out(`picture-${s.id}.jpg`))).toString("base64")));
  const fonts = await page.evaluate(async (text) => {
    const loaded = await Promise.all([400, 500].map((w) => document.fonts.load(`${w} 47px "Shippori Mincho"`, text)));
    await document.fonts.ready;
    return Math.min(...loaded.map((f) => f.length));
  }, s.title + s.caption + s.text);
  if (!fonts) throw new Error("The font did not load");
  const lines = await page.evaluate(([w, h]) => {
    const rows = [];
    for (const el of document.querySelectorAll("p, h1")) {
      const range = document.createRange();
      range.selectNodeContents(el);
      for (const r of range.getClientRects()) rows.push([r.left / w, r.top / h, r.right / w, r.bottom / h]);
    }
    return rows;
  }, [W, H]);
  const end = lines.at(-1)[3];
  console.log(s.id, lines.length, "lines, ends at", end.toFixed(3));
  if (end > 0.965) throw new Error(`${s.id}: the text does not fit`);
  await page.screenshot({ path: decodeURIComponent(out(`${s.id}.png`).pathname.slice(1)) });
  await page.evaluate(() => document.body.classList.add("bare"));
  await page.screenshot({ path: decodeURIComponent(out(`${s.id}-bare.png`).pathname.slice(1)) });
  await writeFile(out(`${s.id}.json`), JSON.stringify(lines));
}));
await browser.close();
