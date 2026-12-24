import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import axe from "axe-core";
import { elementPage, measurePage } from "../../scan/element-page";
import { open } from "../../scan/browser";
import { pool } from "../../scan/browser-workers";
import { contrastMessageKey } from "./site";
import { browser, storyPages } from "./stories-fixtures";

// WCAG AA text contrast (axe-core's color-contrast rule) over every element story at every scale
// and night, as each page loads: hover and focus are not measured. ignoreLength: a one-digit count
// is text, which axe otherwise reports as incomplete. Incomplete is otherwise a failure, except what
// axe cannot read off a page: text over a background image or under another box, the empty value of
// a field and a glyph outside the basic plane.
const UNMEASURED = ["bgImage", "bgOverlap", "emptyValue", "nonBmp"];

async function contrastFailures(url: string, css = "") {
  const tab = await browser.newPage();
  try {
    await open(tab, url);
    if (css) await tab.addStyleTag({ content: css });
    await tab.evaluate(axe.source);
    const nodes = await tab.evaluate(async () => {
      // `checks` is a run option axe documents and its types leave out.
      const options = {
        runOnly: ["color-contrast"],
        checks: { "color-contrast": { options: { ignoreLength: true } } },
      } as axe.RunOptions;
      const { violations, incomplete } = await (window as unknown as { axe: typeof axe }).axe.run(
        document,
        options,
      );
      return [...violations, ...incomplete].flatMap((r) =>
        r.nodes.map((node) => {
          const data: unknown = node.any[0]?.data;
          return { target: node.target.join(" "), data };
        }),
      );
    });
    return nodes
      .filter(({ data }) => !UNMEASURED.includes(contrastMessageKey(data) ?? ""))
      .map(({ target, data }) => `${url}: ${target} ${JSON.stringify(data)}`);
  } finally {
    await tab.close();
  }
}

// Axe misses contrast on clipped cells and gradients, so this check fits the table without its edge shadow. test/integration/behaviour-tables.test.ts checks contrast under the full shadow.
const UNSCROLLED =
  ".hw-table-scroll { background: none !important; overflow: visible !important; } .hw-table-scroll .hw-table { width: 100%; table-layout: fixed; overflow-wrap: anywhere; }";

test(
  "every element story passes AA text contrast",
  async () => {
    const found = await pool(storyPages(), 12, (url) => contrastFailures(url, UNSCROLLED));
    expect(found.flat()).toEqual([]);
  },
  limit(300_000),
);

test(
  "a faint choice count fails the contrast check and brand-elements",
  async () => {
    const url = defined(
      storyPages().find((p) => p.endsWith("/Forms/filter-value/screen/")),
      "screen filter value story",
    );
    const faint = ".hw-choice-count { opacity: 0.8 }";
    expect((await contrastFailures(url, faint)).length).toBeGreaterThan(0);
    const { findings } = await measurePage(browser, elementPage(url), faint);
    expect(findings.some((f) => f.prop === "opacity")).toBe(true);
  },
  limit(60_000),
);

test(
  "faint text in a scrolling table fails the contrast check that lays it out whole",
  async () => {
    const url = defined(
      storyPages().find((p) => p.endsWith("/table-scroll/screen/")),
      "screen scrolling table story",
    );
    // The last column, which sits past the column's edge until the pass fits the table.
    const faint = `${UNSCROLLED} .hw-table-scroll td:last-child { opacity: 0.3 }`;
    expect((await contrastFailures(url, faint)).length).toBeGreaterThan(0);
  },
  limit(60_000),
);
