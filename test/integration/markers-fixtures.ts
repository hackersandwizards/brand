import { afterAll, beforeAll } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser } from "puppeteer-core";
import { ROOT } from "../../scripts/git";
import { launch } from "../../scan/browser";
import type { Reading } from "../../scan/marker-readings";
import { measureMarkers } from "../../scan/markers";

// marker.css on lists at five text sizes, wrapped and not, and on element markers in baseline rows,
// against the rules it replaced: the inline-block list marker lifted by whole pixels (the website's
// .marker-list), the element marker lifted by whole pixels and the browser's own disc (the
// website's list-disc lists).
export const brand = (f: string) => pathToFileURL(join(ROOT, f)).href;
export const item = (i: number) =>
  i % 2
    ? "A longer item that wraps onto a second line when the column is narrow enough to force it"
    : "Short item";
export const page = (
  css: string,
  marker = false,
) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
${marker ? `<link rel="stylesheet" href="${brand("tokens/marker.css")}">` : ""}
<style>
html { scroll-behavior: smooth; }
body { margin: 40px 40px 1200px; max-width: 420px; font-family: var(--font-sans); }
ul { margin: 0; padding: 0; }
.row { display: flex; align-items: baseline; gap: 12px; --hw-marker-size: 0.5625rem; }
.swatch { width: 10px; height: 10px; background: var(--color-purple); }
.glyphs { list-style: none; padding-left: 1.625em; } .glyphs > li { position: relative; }
.glyphs > li::before { content: "•"; position: absolute; left: -1em; width: 1em; text-align: center; }
.dots { list-style: none; } .dots > li { position: relative; margin-top: 40px; }
.dots > li::before { content: ""; position: absolute; top: -32px; left: 0; width: 10px; height: 10px; background: var(--color-teal); }
${css}
</style></head><body>
${[
  [11, 1.5],
  [14, 1.5],
  [16, 1.6],
  [18, 1.45],
  [22, 1.35],
]
  .map(
    ([size, lh]) =>
      `<ul class="hw-marker-list" style="font-size:${size}px;line-height:${lh}">${[0, 1, 2].map((i) => `<li>${item(i)}</li>`).join("")}</ul>`,
  )
  .join("\n")}
<ul class="dots"><li>An item whose square sits above it, not beside its first line</li></ul>
<p class="row"><span class="swatch"></span><span>A heading swatch outside a list</span></p>
<ol style="list-style: decimal; padding-left: 2rem"><li>A numbered item</li></ol>
<ul class="hw-marker-list" style="font-size:16px;line-height:1.6"><li><a href="#" style="text-decoration:underline;text-underline-offset:0.2em">A linked item</a> with more words</li></ul>
<details><summary>Panel</summary><ul class="hw-marker-list" style="font-size:14px;line-height:1.5"><li>An item in a closed panel</li></ul></details>
<ul class="hw-marker-list" style="font-size:16px;line-height:1.75"><li><p style="margin:0">A loose item opens with a paragraph</p></li></ul>
<ul class="hw-marker-list" style="font-size:14px;line-height:1.5"><li>Stored at <code style="font-family:var(--font-code, var(--font-mono))">~/.claude/projects</code> with more words to wrap the item onto a second line here</li></ul>
<ul class="hw-marker-list" style="font-size:11pt;line-height:1.45"><li>Code <code style="font-family:var(--font-code)">git status</code> on the first line</li></ul>
<ul class="hw-marker-list" style="font-size:16px;line-height:1.6"><li><code style="font-family:var(--font-code);font-size:0.8125em;padding:0.125em 0.375em;background:var(--color-bg)">git status</code> is clean, an item opening with a code chip</li></ul>
<ul class="hw-marker-list" style="font-size:14px;line-height:1.5;padding-left:1.625em"><li style="padding-left:0.375em">An item padded less than the marker indent, as Tailwind prose pads it</li></ul>
<ul class="glyphs"><li>An item behind a bullet glyph drawn as content</li></ul>
<ul class="hw-marker-list" style="font-size:16px;line-height:1.6"><li style="list-style:disc">An item that keeps the browser's disc beside the square</li></ul>
<div class="row" style="font-size:15px;line-height:1.4"><span class="hw-marker"></span>Bare text beside a marker</div>
<div class="row" style="font-size:20px;line-height:1.4"><span class="hw-marker"></span><span>Row text</span></div>
<div class="row" style="font-size:15px;line-height:1.4"><span class="hw-marker"></span><span>Row text</span></div>
<div class="row caps" style="font-size:15px;line-height:1.4;text-transform:uppercase;--hw-marker-mid:0.5cap"><span class="hw-marker"></span><span>A label in capitals</span></div>
</body></html>`;
// A body shrunk with CSS zoom, as a slide's fit guard does it. `setting` is what the page declares
// on the zoomed element beside the zoom.
export const ZOOM = 0.96897;

export const dir = mkdtempSync(join(tmpdir(), "brand-markers-"));
export const file = (name: string, html: string) => {
  writeFileSync(join(dir, name), html);
  return pathToFileURL(join(dir, name)).href;
};
export const NEW = file("new.html", page("", true));

export let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
});

// Each page and scale is measured once: two tests read NEW at 2x and two read OLD at 4x.
const measured = new Map<string, Promise<Reading[]>>();
export const all = (url: string, scale: number) => {
  const key = `${url} ${scale}`;
  const run = async () => [
    ...(await measureMarkers(browser, url, { scale })),
    ...(await measureMarkers(browser, url, { scale, newline: true })),
  ];
  const cached = measured.get(key);
  if (cached) return cached;
  const pending = run();
  measured.set(key, pending);
  return pending;
};
export const show = (rs: Reading[]) =>
  rs.map((r) => `${r.label} ${r.kind} ${r.scale}x newline:${r.newline} ${r.offset.toFixed(2)}`);

// Every 1/64px offset of the first line, the side just under a whole pixel (the slide stage's
// 0.5625rem at 1920): an unrounded side painted a pixel short at one offset in 64.
export const fractional = (css: string) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>
body { margin: 40px; font-family: var(--font-sans); font-size: 36px; line-height: 1.4;
  --hw-marker-size: 11.984375px; }
ul { margin: 0; padding: 0; } .slot { height: 72px; }
.row { display: flex; align-items: baseline; gap: 24px; }
${css}
</style></head><body>
${Array.from({ length: 64 }, (_, k) => `<div class="slot"><div class="row" style="padding-top:${k / 64}px"><span class="hw-marker"></span><span>Row ${k}</span></div></div>`).join("")}
${Array.from({ length: 64 }, (_, k) => `<div class="slot"><ul class="hw-marker-list" style="padding-top:${k / 64}px"><li>Item ${k}</li></ul></div>`).join("")}
</body></html>`;
