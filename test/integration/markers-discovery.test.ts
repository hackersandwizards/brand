import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { installMarkerDom } from "../../scan/marker-dom";
import { hasMarkers } from "../../scan/marker-page";
import { failing, measureMarkers } from "../../scan/markers";
import { NEW, all, brand, browser, file, page } from "./markers-fixtures";

const DISC = `.hw-marker-list { list-style: disc; padding-left: 1.25rem }`;
const NATIVE = file("disc.html", page(DISC));

test(
  "the first pass finds a page with a marker and passes over one without",
  async () => {
    const none = file(
      "none.html",
      `<!doctype html><ol><li>A numbered item</li></ol><p><span style="display:inline-block;width:10px;height:10px;background:teal"></span> A swatch outside a list</p>`,
    );
    expect(await Promise.all([NEW, none].map((url) => hasMarkers(browser, url)))).toEqual([
      true,
      false,
    ]);
  },
  limit(30_000),
);

test(
  "marker discovery retains the first kind and the declared source for each text node",
  async () => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<style>
      ul { list-style: disc }
      li::before { content: ""; display: inline-block; width: 8px; height: 8px; background: teal }
      li span { display: inline-block; width: 8px; height: 8px; background: teal }
      .element-only::before { content: none }
    </style>
    <ul><li><span data-hw-exception="ignored"></span> One</li></ul>
    <ol><li data-hw-exception="declared">Two</li></ol>
    <ol><li class="element-only"><span data-hw-exception="declared"></span> Three</li></ol>
    <div style="opacity:0"><ul><li>Hidden</li></ul></div>`);
      const dom = await installMarkerDom(page);
      const matches = await dom.evaluate((api) =>
        api.findMarkers(["declared", "ignored"]).map(({ kind, text, exception }) => ({
          kind,
          text: text.data.trim(),
          exception,
        })),
      );
      expect(matches).toEqual([
        { kind: "before", text: "One" },
        { kind: "before", text: "Two", exception: "declared" },
        { kind: "element", text: "Three", exception: "declared" },
      ]);
    } finally {
      await page.close();
    }
  },
  limit(30_000),
);

test.each([
  [
    "a 16 px pseudo square wins over a disc",
    '<ul class="disc"><li class="square">Line</li></ul>',
    ["before"],
  ],
  [
    "a 17 px pseudo square is too large",
    '<ul><li class="square" style="--side:17px">Line</li></ul>',
    [],
  ],
  ["a glyph is recognized without a disc", '<ul><li class="glyph">Line</li></ul>', ["glyph"]],
  [
    "a painted 16 px square is recognized",
    '<ul><li><span class="painted"></span> Line</li></ul>',
    ["element"],
  ],
  [
    "a painted 17 px square is too large",
    '<ul><li><span class="painted" style="--side:17px"></span> Line</li></ul>',
    [],
  ],
  [
    "a transparent square paints no marker",
    '<ul><li><span class="painted" style="background:transparent"></span> Line</li></ul>',
    [],
  ],
  [
    "a rectangle is not a square marker",
    '<ul><li><span class="painted" style="height:12px"></span> Line</li></ul>',
    [],
  ],
  [
    "an unclassed square must be the first element",
    '<ul><li><b>Lead</b><span class="painted"></span> Line</li></ul>',
    [],
  ],
  [
    "a brand marker can follow the first element",
    '<ul><li><b>Lead</b><span class="painted hw-marker"></span> Line</li></ul>',
    ["element"],
  ],
] as const)(
  "marker discovery: %s",
  async (_description, html, expected) => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<style>
      ul { list-style: none }
      ul.disc { list-style: disc }
      .square::before, .painted {
        content: ""; display: inline-block; background: teal;
        width: var(--side, 16px); height: var(--side, 16px)
      }
      .glyph::before { content: "•" }
    </style>${html}`);
      const dom = await installMarkerDom(page);
      expect(await dom.evaluate((api) => api.findMarkers().map(({ kind }) => kind))).toEqual(
        expected,
      );
    } finally {
      await page.close();
    }
  },
  limit(30_000),
);

test.each([
  {
    name: "a glyph and a disc",
    before: 'li::before { content: "•" }',
    kind: "glyph",
    double: true,
  },
  { name: "a native disc alone", before: "", kind: "native", double: false },
])("measures $name", async ({ before, kind, double }) => {
  const page = await browser.newPage();
  try {
    await page.setContent(
      `<style>ul { list-style: disc } ${before}</style><ul><li>A list item</li></ul>`,
    );
    const dom = await installMarkerDom(page);
    const markers = await dom.evaluate((api) =>
      api.buildProbes(api.findMarkers()).probes.map(({ kind, double }) => ({ kind, double })),
    );
    expect(markers).toEqual([{ kind, double }]);
  } finally {
    await page.close();
  }
});

test.each([
  [
    "a square above its line has a zero-width marker clip",
    '<ul><li class="square above">Line</li></ul>',
    { kind: "before", x: 11, width: 0, textX: 0, double: false },
  ],
  [
    "an inline square and a native disc compete",
    '<ul class="disc"><li class="square">Line</li></ul>',
    { kind: "before", x: -1, width: 8.5, textX: 8, double: true },
  ],
  [
    "an emptied native marker does not compete",
    '<ul class="disc"><li class="square quiet">Line</li></ul>',
    { kind: "before", x: -1, width: 8.5, textX: 8, double: false },
  ],
  [
    "an element marker in a nested row uses its own anchor and does not compete",
    '<ul class="disc"><li><code class="row"><span class="hw-marker"></span> Line</code></li></ul>',
    { kind: "element", x: -1, width: 10, textX: 20, double: false },
  ],
] as const)(
  "marker probe geometry: %s",
  async (_description, html, expected) => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<style>
      body { margin: 0; font: 16px/24px monospace }
      ul { margin: 0; padding: 0; list-style: none }
      ul.disc { list-style: disc }
      li { position: relative }
      .square::before, .hw-marker {
        content: ""; display: inline-block; width: 8px; height: 8px; background: teal
      }
      .above::before { position: absolute; left: 12px; top: -10px }
      .quiet::marker { content: none }
      .row { display: flex; gap: 12px }
      .hw-marker { flex: none }
    </style>${html}`);
      const dom = await installMarkerDom(page);
      const probes = await dom.evaluate(async (api) => {
        const matches = api.findMarkers();
        await api.rewriteLines(matches);
        return api.buildProbes(matches).probes.map(({ kind, marker, text, double }) => ({
          kind,
          x: marker.x,
          width: marker.width,
          textX: text.x,
          double,
        }));
      });
      expect(probes).toEqual([expected]);
    } finally {
      await page.close();
    }
  },
  limit(30_000),
);

// An area mark opening a list item is an icon, not a list marker. The control: the same box
// without the class is measured.
test(
  "an area mark opening a list item is no marker",
  async () => {
    const row = (cls: string) =>
      `<!doctype html><ul style="list-style:none"><li><span class="${cls}" style="width:14px;height:14px;display:inline-block;background:teal"></span> Blog</li></ul>`;
    const urls = [file("mark.html", row("hw-mark")), file("box.html", row("box"))];
    expect(await Promise.all(urls.map((url) => hasMarkers(browser, url)))).toEqual([false, true]);
  },
  limit(30_000),
);

// A marker inside a [data-hw-exception], declared in brand-elements.json or not, is found and
// measured, as one outside any is; a declared one is reported apart (below).
test(
  "a marker inside any [data-hw-exception] is found",
  async () => {
    const list = (attr: string) =>
      `<div ${attr}><ul style="list-style:none"><li><span style="width:8px;height:8px;display:inline-block;background:teal"></span> Stop</li></ul></div>`;
    const exception = file("exception.html", `<!doctype html>${list('data-hw-exception="track"')}`);
    const own = file("own.html", `<!doctype html>${list("")}`);
    expect(
      await Promise.all([
        hasMarkers(browser, exception, { exceptions: ["track"] }),
        hasMarkers(browser, exception, { exceptions: ["other"] }),
        hasMarkers(browser, own),
      ]),
    ).toEqual([true, true, true]);
  },
  limit(30_000),
);

test(
  "the browser's disc is found and fails",
  async () => {
    const rs = (await all(NATIVE, 2)).filter((r) => r.kind === "native");
    expect(rs.length).toBe(46);
    expect(rs.some(failing)).toBe(true);
    expect(rs.some((r) => r.double)).toBe(false);
  },
  limit(60_000),
);

test(
  "one marker per item: an emptied ::marker and a row deeper in a disc item are not two",
  async () => {
    const page = file(
      "one.html",
      `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<style>body { margin: 40px; max-width: 420px; font-family: var(--font-sans); font-size: 16px; line-height: 1.6; }
.quiet::marker { content: none; } .row { display: flex; align-items: baseline; gap: 12px; }</style>
</head><body><ul class="hw-marker-list"><li class="quiet" style="list-style:disc">An emptied marker</li></ul>
<ul style="list-style:disc;padding-left:1.25rem"><li><div class="row"><span class="hw-marker"></span><span>A row in a disc item</span></div></li></ul>
<ul class="hw-marker-list"><li style="list-style:disc">The control keeps its disc</li></ul></body></html>`,
    );
    const rs = await measureMarkers(browser, page, { scale: 2 });
    expect(rs.filter((r) => r.double).map((r) => r.label.includes("The control"))).toEqual([true]);
  },
  limit(60_000),
);
