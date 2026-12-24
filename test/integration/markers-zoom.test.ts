import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { failing } from "../../scan/markers";
import { ZOOM, all, brand, file, item, show } from "./markers-fixtures";

const zoomed = (setting: string) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>body { margin: 40px; max-width: 420px; font-family: var(--font-sans); }
ul { margin: 0; padding: 0; } .row { display: flex; align-items: baseline; gap: 12px; }</style>
</head><body><div style="zoom: ${ZOOM}; ${setting}">
${[
  [14, 1.5],
  [16, 1.6],
  [18, 1.45],
  [22, 1.35],
  [24, 1.4],
]
  .map(
    ([size, lh]) =>
      `<ul class="hw-marker-list" style="font-size:${size}px;line-height:${lh}"><li>${item(1)}</li></ul>
<div class="row" style="font-size:${size}px;line-height:${lh}"><span class="hw-marker"></span><span>Row text</span></div>`,
  )
  .join("\n")}
</div></body></html>`;

// The sizes that sat 0.83 to 0.91 px high on a sweep of 11 to 36 px text at line heights 1.35 to
// 1.6: at 31 px unzoomed and 32 px at 0.96897 from a descent of 0.2421875em where Chrome takes
// Inter's 494/2048, at 0.92 from a half-leading of a whole real pixel landing just under it.
const SWEEP: [number, [number, number][]][] = [
  [
    1,
    [
      [31, 1.35],
      [31, 1.6],
    ],
  ],
  [
    ZOOM,
    [
      [32, 1.35],
      [32, 1.6],
    ],
  ],
  [
    0.92,
    [
      [17, 1.6],
      [24, 1.45],
      [27, 1.45],
      [30, 1.45],
      [34, 1.6],
    ],
  ],
];
const swept = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>body { margin: 40px; max-width: 900px; font-family: var(--font-sans); } ul { margin: 0; padding: 0; }</style>
</head><body>${SWEEP.map(
  ([zoom, cases]) =>
    `<div style="zoom: ${zoom}; --hw-zoom: ${zoom}">${cases.map(([size, lh]) => `<ul class="hw-marker-list" style="font-size:${size}px;line-height:${lh}"><li>Item ${size}/${lh}</li></ul>`).join("")}</div>`,
).join("\n")}</body></html>`;

// A page that scrolls inside an element, as an Astrobook catalog does: html holds the window still
// and main scrolls, with the list below its first screen.
const inner = `<!doctype html><html style="overflow:hidden;height:100%"><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>body { margin: 0; height: 100%; font-family: var(--font-sans); }
main { height: 100%; overflow: auto; padding: 0 40px; } ul { margin: 0; padding: 0; }</style>
</head><body><main><div style="height:3000px"></div>
<ul class="hw-marker-list" style="font-size:16px;line-height:1.6">${[0, 1, 2].map((i) => `<li>${item(i)}</li>`).join("")}</ul>
<div style="height:3000px"></div></main></body></html>`;

// A page that refits itself to its content, as a slide's fit guard does it: a ResizeObserver
// shrinks the box with CSS zoom and sets --hw-zoom. The longer lines brand-markers writes wrap and
// shrink it from 1 to about 0.6; boxes read before that refit sat 6 to 7 px off.
const refit = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>body { margin: 40px; font-family: var(--font-sans); }
.fit { width: 360px; height: 140px; overflow: hidden; } .fit > div { width: 360px; }
ul { margin: 0; padding: 0; } .row { display: flex; align-items: baseline; gap: 12px; }</style>
</head><body><div class="fit"><div>
<ul class="hw-marker-list" style="font-size:24px;line-height:1.4"><li>One item that fills a line</li><li>Another item that fills one</li><li>A third item filling a line</li></ul>
<div class="row" style="font-size:24px;line-height:1.4"><span class="hw-marker"></span><span>A row filling one line</span></div>
</div></div><script>
const box = document.querySelector(".fit > div");
new ResizeObserver(() => {
  box.style.zoom = 1;
  const zoom = Math.min(1, 140 / box.scrollHeight);
  box.style.zoom = zoom;
  box.style.setProperty("--hw-zoom", zoom);
}).observe(box);
</script></body></html>`;
const ZOOMED = file("zoomed.html", zoomed(`--hw-zoom: ${ZOOM}`));
const ZOOMED_UNSET = file("zoomed-unset.html", zoomed(""));
const INNER = file("inner.html", inner);
const REFIT = file("refit.html", refit);
const SWEPT = file("swept.html", swept);

test.each([2, 4])(
  "under a CSS zoom of 0.96897, --hw-zoom holds marker.css within 0.25 px at %dx, and leaving it out fails",
  async (scale) => {
    const rs = await all(ZOOMED, scale);
    expect(rs.filter((r) => r.kind === "before").length).toBe(10);
    expect(rs.filter((r) => r.kind === "element").length).toBe(10);
    expect(show(rs.filter(failing))).toEqual([]);
    const unset = (await all(ZOOMED_UNSET, scale)).filter(failing);
    expect(unset.some((r) => r.kind === "before")).toBe(true);
    expect(unset.some((r) => r.kind === "element")).toBe(true);
  },
  limit(60_000),
);

test.each([2, 4])(
  "marker.css holds the sizes a sweep found off, unzoomed and zoomed, at %dx",
  async (scale) => {
    const rs = await all(SWEPT, scale);
    expect(rs.length).toBe(18);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);

test(
  "a list below the first screen of an inner scroller is measured",
  async () => {
    const rs = await all(INNER, 2);
    expect(rs.length).toBe(6);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);

test(
  "a page that refits itself after the lines are rewritten is measured once it settles",
  async () => {
    const rs = await all(REFIT, 2);
    expect(rs.length).toBe(8);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);
