import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { failing, measureMarkers } from "../../scan/markers";
import { brand, browser, file, fractional, show } from "./markers-fixtures";

// The planted defect: the square back at the unrounded side.
const UNROUNDED = `.hw-marker, ul > li::before {
  width: var(--hw-marker-size) !important; height: var(--hw-marker-size) !important }`;
const PLANTED = file("unrounded.html", fractional(UNROUNDED));

test(
  "an unrounded side fails at some 1/64 px offset, element and list alike",
  async () => {
    const rs = (await measureMarkers(browser, PLANTED, { scale: 4 })).filter(failing);
    expect(rs.some((r) => r.kind === "element")).toBe(true);
    expect(rs.some((r) => r.kind === "before")).toBe(true);
  },
  limit(60_000),
);

// A timeline's waypoint: a square ::before placed on the item's left edge, far left of its text,
// turned into a diamond or not. It is read in its own box: turning it about its middle, by
// transform or by rotate, or moving the text away leaves the reading; moving it down 2 px, by top
// or by translate, moves the reading 2 px. One ending just short of its text is read too.
test(
  "an absolutely placed ::before is read whole, however far left of its text and turned",
  async () => {
    const stop = (pad: string, cls = "") =>
      `<li style="padding-left:${pad}" class="${cls}"><p>2025 to now</p><h3 style="margin:0">Co-founder</h3></li>`;
    const url = file(
      "stops.html",
      `<!doctype html><style>body{margin:40px;font:16px/1.5 sans-serif}ol{list-style:none;padding:0}
li{position:relative;height:80px}li::before{content:"";position:absolute;left:1px;top:6px;width:11px;height:11px;background:#fff;border:1px solid #000}
.turn::before{transform:rotate(45deg)}.rotate::before{rotate:45deg}.lower::before{top:8px}.moved::before{translate:0 2px}
p{font-size:.8rem;text-transform:uppercase;margin:0}</style><ol>${[
        stop("2.6rem", "turn"),
        stop("2.6rem"),
        stop("1.4rem", "turn"),
        stop("1.4rem"),
        stop("2.6rem", "rotate"),
        stop("2.6rem", "turn lower"),
        stop("2.6rem", "turn moved"),
        stop("13.5px"),
      ].join("")}</ol>`,
    );
    const rs = (await measureMarkers(browser, url, { scale: 2 })).map((r) => r.offset);
    expect(rs.length).toBe(8);
    const [far, square, near, nearSquare, rotated, lower, moved, close] = rs;
    const reference = defined(far, "far marker offset");
    for (const o of [square, near, nearSquare, rotated, close])
      expect(Math.abs(defined(o, "marker offset") - reference)).toBeLessThan(0.25);
    for (const o of [lower, moved])
      expect(Math.abs(defined(o, "marker offset") - reference - 2)).toBeLessThan(0.25);
  },
  limit(60_000),
);

// The talks print page: 1920 px slides in a 1280 px window, a label's marker scrolled into view and
// its text right of the viewport.
test(
  "a text box right of the viewport is measured",
  async () => {
    const wide = file(
      "wide.html",
      `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>body { margin: 40px; width: 1800px; font-family: var(--font-sans); }
.row { display: flex; align-items: baseline; gap: 40px; margin-left: 1220px; }</style>
</head><body><div class="row" style="font-size:16px;line-height:1.4"><span class="hw-marker"></span><span>Row text</span></div></body></html>`,
    );
    const rs = await measureMarkers(browser, wide, { scale: 2, width: 1280 });
    expect(rs.length).toBe(1);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);
