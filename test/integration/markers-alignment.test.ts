import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { failing } from "../../scan/markers";
import { NEW, all, file, page, show } from "./markers-fixtures";

const OLD_LIST = `.hw-marker-list { list-style: none }
.hw-marker-list > li { padding-left: 1rem }
.hw-marker-list > li::before { content: ""; display: inline-block; width: 0.375rem;
  height: 0.375rem; margin-inline: -1rem 0.625rem; background: var(--color-teal);
  vertical-align: round(calc(0.273em - 0.1875rem), 1px) }`;
const OLD_ELEMENT = `.hw-marker { flex-shrink: 0; width: 0.5625rem; height: 0.5625rem;
  background: var(--color-teal); position: relative;
  top: calc(-1 * round(calc(0.273em - 0.28125rem), 1px)) }`;
// marker.css with the middle on the x-height middle, which read low beside capitals and ascenders.
const X_MIDDLE = file(
  "x-middle.html",
  page(".hw-marker-list, .row:not(.caps) { --hw-marker-mid: 0.5ex }", true),
);
const OLD = file("old.html", page(`${OLD_LIST}\n${OLD_ELEMENT}`));

test.each([2, 4])(
  "marker.css sits within 0.25 px at %dx, with and without a newline after <li>",
  async (scale) => {
    const rs = await all(NEW, scale);
    expect(rs.filter((r) => r.kind === "before").length).toBe(46);
    expect(rs.filter((r) => r.kind === "element").length).toBe(8);
    const singles = rs.filter((r) => r.kind !== "glyph").filter((r) => !r.double);
    expect(show(singles.filter(failing))).toEqual([]);
    // The square sits right, but the item keeps the disc: it fails, and only it.
    const double = rs.filter((r) => r.double);
    const doubleFindings = double.map((r) => ({
      keptDisc: r.label.includes("An item that keeps"),
      squareAligned: Math.abs(r.offset) <= 0.25,
      rejected: failing(r),
    }));
    expect(doubleFindings).toEqual([
      { keptDisc: true, squareAligned: true, rejected: true },
      { keptDisc: true, squareAligned: true, rejected: true },
    ]);
  },
  limit(60_000),
);

test(
  "the old list marker fails: off centre at some size, first lines indented after a newline",
  async () => {
    const rs = (await all(OLD, 4)).filter((r) => r.kind === "before");
    const initial = rs.filter((r) => !r.newline);
    expect(initial.some((r) => Math.abs(r.offset) > 0.25)).toBe(true);
    const tight = rs.filter((r) => r.newline).filter((r) => !r.label.includes("loose"));
    expect(tight.length).toBeGreaterThan(0);
    expect(Math.min(...tight.map((r) => Number(r.indent)))).toBeGreaterThan(3);
  },
  limit(60_000),
);

test(
  "the middle on the x-height middle fails, list and element alike",
  async () => {
    const rs = (await all(X_MIDDLE, 4)).filter((r) => r.kind !== "glyph");
    const failed = rs.filter(failing);
    expect(failed.filter((r) => r.kind === "before").length).toBeGreaterThan(30);
    expect(failed.some((r) => r.kind === "element")).toBe(true);
  },
  limit(60_000),
);

test(
  "the old element marker fails at some size",
  async () => {
    const rs = (await all(OLD, 4)).filter((r) => r.kind === "element");
    expect(rs.length).toBe(8);
    expect(rs.some(failing)).toBe(true);
  },
  limit(60_000),
);

test(
  "a bullet glyph drawn as ::before content is found",
  async () => {
    const rs = (await all(NEW, 2)).filter((r) => r.kind === "glyph");
    expect(rs.length).toBe(2);
    expect(rs.every((r) => Number.isFinite(r.offset))).toBe(true);
  },
  limit(60_000),
);
