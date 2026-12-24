import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { assert, expect, test } from "vitest";
import type { Viewport } from "puppeteer-core";
import { addCss, open } from "../../scan/browser";
import catalogs from "../../expert/catalogs.json";
import { page } from "./site";
import { browser, storyPages } from "./stories-fixtures";

// In a filter bar the choices and both selects (an app's form-input, the brand's hw-field
// hw-select) stand one height: the control height by mouse, the touch target on a touch screen,
// day and night. The control: 32 px choices beside 40 px selects.
const BEFORE = `[data-hw-scale="dense"] { --hw-choice-height: 2rem; --hw-field-height: 2.5rem }
.form-input { min-height: 2.5rem; padding-block: 0.5rem }`;
const mouse = { width: 1440, height: 900, isMobile: false, hasTouch: false };
const touch = { width: 390, height: 900, isMobile: true, hasTouch: true };
const storyUrl = (suffix: string) => {
  const url = storyPages().find((entry) => entry.endsWith(suffix));
  assert(url, `Expected a catalog story ending in ${suffix}`);
  return url;
};

async function controlHeights(viewport: Viewport, theme: string, css: string) {
  const tab = await browser.newPage();
  try {
    await tab.setViewport(viewport);
    await open(tab, storyUrl("/Forms/filter-bar/dense/"));
    await tab.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    await addCss(tab, css);
    return await tab.$$eval(".expert-frame :is(.hw-choice, select)", (els) => [
      ...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height))),
    ]);
  } finally {
    await tab.close();
  }
}

test.each([
  { pointer: "mouse", viewport: mouse, theme: "light", height: 38 },
  { pointer: "mouse", viewport: mouse, theme: "dark", height: 38 },
  { pointer: "touch", viewport: touch, theme: "light", height: 44 },
  { pointer: "touch", viewport: touch, theme: "dark", height: 44 },
])(
  "a filter bar's controls share a $height px height by $pointer in $theme",
  async ({ viewport, theme, height }) => {
    expect(await controlHeights(viewport, theme, "")).toEqual([height]);
  },
  limit(60_000),
);

test.each([
  { pointer: "mouse", viewport: mouse },
  { pointer: "touch", viewport: touch },
])(
  "the old filter bar styles mix control heights by $pointer",
  async ({ viewport }) => {
    expect((await controlHeights(viewport, "light", BEFORE)).length).toBeGreaterThan(1);
  },
  limit(60_000),
);

// The box without text stands on the axis and at the pitch of the boxes with text.
async function checkStoryGeometry(scale: string, viewport: Viewport, css: string) {
  const tab = await browser.newPage();
  try {
    await tab.setViewport(viewport);
    await open(tab, storyUrl(`/checkbox-and-radio/${scale}/`));
    await addCss(tab, css);
    return await tab.$$eval(".sample .hw-check", (els) => {
      const mid = els.map((e) => {
        const r = e.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2] as const;
      });
      const round = (n: number) => Math.round(n * 4) / 4;
      return [
        new Set(mid.map(([x]) => round(x))).size,
        new Set(
          mid.slice(1).map(([, y], i) => {
            const previous = mid[i];
            if (!previous) throw new Error("Missing previous checkbox midpoint");
            return round(y - previous[1]);
          }),
        ).size,
      ];
    });
  } finally {
    await tab.close();
  }
}

test.each([
  ["screen", "mouse", mouse],
  ["dense", "mouse", mouse],
  ["print", "mouse", mouse],
  ["stage", "mouse", mouse],
  ["screen", "touch", touch],
  ["dense", "touch", touch],
  ["print", "touch", touch],
  ["stage", "touch", touch],
] as const)(
  "a %s check story's marks share one axis and pitch by %s",
  async (scale, _pointer, viewport) => {
    expect(await checkStoryGeometry(scale, viewport, "")).toEqual([1, 1]);
  },
  limit(60_000),
);

test(
  "a margin on the lone check's target moves it off the rows' pitch",
  async () => {
    const gap = ".sample > * + * { margin-top: 0.5em !important }";
    expect(await checkStoryGeometry("screen", mouse, gap)).not.toEqual([1, 1]);
  },
  limit(60_000),
);

test.each([
  ["catalog/index.html", "page"],
  ["catalog/dashboard/Actions/button/dense/index.html", "true"],
])("%s links every catalog once, Catalog current", (path, current) => {
  const navs = [...page(path).matchAll(/<nav[^>]*data-hw-catalogs[^>]*>.*?<\/nav>/gs)].map(
    ([nav]) => nav,
  );
  expect(navs.length).toBe(1);
  const links = [...defined(navs[0], "catalog navigation").matchAll(/<a([^>]*)>([^<]*)<\/a>/g)].map(
    ([, attrs, name]) => [
      name,
      defined(attrs, "navigation link attributes").match(/aria-current="(\w+)"/)?.[1],
    ],
  );
  expect(links.map(([name]) => name)).toEqual([
    "Brand",
    "Catalog",
    ...catalogs.filter((c) => c.name !== "Brand").map((c) => c.name),
  ]);
  expect(links.filter(([, cur]) => cur)).toEqual([["Catalog", current]]);
});
