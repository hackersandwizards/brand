import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { assert, expect, test } from "vitest";
import { pathToFileURL } from "node:url";
import own from "../../package.json";
import { ELEMENTS } from "../../scan/element-rules";
import { measurePage } from "../../scan/element-page";
import { DEMOS } from "../../catalog/element-demos";
import { createBrowserColorProbe } from "./color-probe";
import { browser, file, only, page, targetFile } from "./elements-fixtures";

// An element inside an exception's instance is not measured.
test(
  "every element matches its rule in every scale and theme",
  async () => {
    const r = await measurePage(browser, targetFile("clean.html", page()));
    expect(r.findings).toEqual([]);
    expect(r.seen.sort()).toEqual(Object.keys(ELEMENTS).sort());
    expect(r.exceptions).toEqual(["total-band"]);
  },
  limit(60_000),
);

test(
  "a read-only check that loses its tick mask or its ring's scale is red",
  async () => {
    const r = await measurePage(
      browser,
      targetFile(
        "drift-readonly.html",
        page(".hw-check[data-readonly] { mask: none; scale: none }"),
      ),
    );
    const props = r.findings.filter((f) => f.element === "check").map((f) => f.prop);
    expect(props).toContain("mask-image");
    expect(props).toContain("scale");
  },
  limit(60_000),
);

// Every instance is measured, not one per kind: one drifted pill among 2,000 is red, and only it.
test(
  "one drifted instance among many is red",
  async () => {
    const pill = '<span class="hw-pill">pdf</span>';
    const pills =
      pill.repeat(1234) + '<span class="hw-pill" id="odd">pdf</span>' + pill.repeat(765);
    const r = await measurePage(
      browser,
      targetFile(
        "one-of-many.html",
        page("#odd { padding-left: 13px }").replace("</body>", `${pills}</body>`),
      ),
    );
    expect(r.findings.map((f) => f.prop)).toEqual(["padding-left"]);
  },
  limit(60_000),
);

test.each([
  { kind: "opaque", color: "rgb(51 102 153)", alpha: 1 },
  { kind: "translucent", color: "rgb(51 102 153 / 0.5)", alpha: 0.5 },
  { kind: "transparent", color: "rgb(51 102 153 / 0)", alpha: 0 },
])(
  "reads $kind alpha from the browser",
  async ({ color, alpha }) => {
    const tab = await browser.newPage();
    try {
      const colors = await tab.evaluateHandle(createBrowserColorProbe);
      const result = await tab.evaluate(
        ({ rgba }, input) => rgba(document.body, input),
        colors,
        color,
      );
      expect(result).toEqual([0.2, 0.4, 0.6, alpha]);
    } finally {
      await tab.close();
    }
  },
  limit(30_000),
);

// A set priority never takes the outline that means "no value": P2 to P4 fill, each lighter, on
// the theme's own neutral (P3 and P4 share P2's text and fill colour, at less strength).
test(
  "priority pills P2 to P4 fade on a fill, day and night, and none is the outline",
  async () => {
    const row = [2, 3, 4]
      .map((p) => `<span class="hw-pill" data-priority="${p}">P${p}</span>`)
      .join("");
    const html = only(`<div>${row}</div><div data-theme="dark">${row}</div>`);
    const tab = await browser.newPage();
    await tab.goto(pathToFileURL(file("priority.html", html)).href);
    const colors = await tab.evaluateHandle(createBrowserColorProbe);
    const themes = await tab.evaluate(({ rgba }) => {
      const read = (color: string) => {
        const [r, g, b, a] = rgba(document.body, color);
        return { rgb: [r, g, b].join(" "), a };
      };
      return [...document.querySelectorAll("body > div")].map((d) =>
        [...d.children].map((e) => {
          const s = getComputedStyle(e);
          return {
            bg: read(s.backgroundColor),
            border: read(s.borderTopColor),
            text: read(s.color),
          };
        }),
      );
    }, colors);
    await tab.close();
    const fades = themes.map(([p2, p3, p4]) => {
      assert(p2, "Expected a measured P2 pill");
      assert(p3, "Expected a measured P3 pill");
      assert(p4, "Expected a measured P4 pill");
      return [p2.bg.a > p3.bg.a, p3.bg.a > p4.bg.a, p4.bg.a > 0];
    });
    expect(fades).toEqual([
      [true, true, true],
      [true, true, true],
    ]);
    expect(themes.map((theme) => theme.map(({ border }) => border.a))).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ]);
    const pigments = themes.map((theme) => theme.map(({ bg, text }) => [bg.rgb, text.rgb]));
    expect(pigments).toEqual(pigments.map(([p2]) => [p2, p2, p2]));
  },
  limit(60_000),
);

// The scaffolding catalog shell's own card and pill (data-hw-shell): neither measured nor shown.
test(
  "an element of the catalog shell is not measured",
  async () => {
    const shell =
      '<a data-hw-shell class="hw-card" style="border-radius: 0"><span data-hw-shell class="hw-pill" style="padding: 0">3 states</span></a>';
    const html = only(
      `${shell}<div data-hw-tile="label" data-hw-version="${own.version}">${DEMOS.label}</div>`,
    );
    const r = await measurePage(browser, targetFile("shell.html", html));
    expect(r.findings).toEqual([]);
    expect(r.seen).toEqual(["label"]);
    // Control: the same markup without the marker is measured.
    const bare = await measurePage(
      browser,
      targetFile("no-shell.html", html.replaceAll("data-hw-shell ", "")),
    );
    expect(bare.findings.map((f) => f.element)).toContain("card");
    expect(bare.seen).toContain("card");
  },
  limit(60_000),
);

// A focus-ring tile names its source beside the sample, a link into brand's published portal or to
// the element's entry on any host: the sample is measured, those links not.
test(
  "the focus-ring tile measures its sample, not the link to brand's catalogue beside it",
  async () => {
    const meta = `<p>from brand · <a href="https://hackersandwizards.github.io/brand/#elements/hw-focus-ring">entry</a> · <a href="https://hackersandwizards.github.io/brand/catalog/">catalog</a> · <a href="http://brand.localhost/#elements/hw-focus-ring">local</a></p>`;
    const tile = (sample: string) =>
      `<div data-hw-tile="focus-ring" data-hw-version="${own.version}">${meta}<div class="body">${sample}</div></div>`;
    const run = async (name: string, sample: string, css = "") => {
      const r = await measurePage(
        browser,
        targetFile(name, only(`<style>${css}</style>${tile(sample)}`, "hw-focus-ring")),
      );
      return { labels: [...new Set(r.findings.map((f) => f.label))], seen: r.seen };
    };
    const styled = await run(
      "meta-styled.html",
      '<a href="#">A link to focus</a>',
      "p a { outline: none !important }",
    );
    expect(styled.labels).toEqual([]);
    // Control: the sample's own ring broken fails, naming the sample.
    const broken = await run(
      "sample-broken.html",
      '<a href="#">A link to focus</a>',
      ".body a { outline: none !important }",
    );
    expect(broken.labels).toEqual(['a "A link to focus"']);
    // A tile holding only the link shows no focus ring.
    const empty = await run("meta-only.html", "<span>No sample</span>");
    expect(empty.seen).toEqual([]);
  },
  limit(60_000),
);

// A closed fold draws its elements once opened, so they are measured open: a focusable in a shut
// fold takes no focus and reads as having no ring.
test(
  "an element in a closed details is measured open; a header's menu stays shut",
  async () => {
    const fold = (inner: string) => only(inner, "hw-focus-ring");
    const tile = `<div data-hw-tile="focus-ring" data-hw-version="${own.version}">${DEMOS["focus-ring"]}</div>`;
    const closed = await measurePage(
      browser,
      targetFile("fold.html", fold(`<details><summary>Mehr</summary>${tile}</details>`)),
    );
    expect(closed.findings).toEqual([]);
    // Control: the menu in a header is left shut, and its focusable reads no ring.
    const menu = await measurePage(
      browser,
      targetFile(
        "menu.html",
        fold(`<header><details><summary>Menü</summary>${tile}</details></header>`),
      ),
    );
    expect(menu.findings.map((f) => f.prop)).toEqual(["outline-style"]);
  },
  limit(60_000),
);

// Tailwind's preflight: every element a solid border of no width, which draws nothing.
test(
  "a border of no width is no drift, whatever its style; a drawn one is",
  async () => {
    const unruled = (css: string) =>
      page(css).replace(
        "</body>",
        '<dl class="hw-facts"><div><dt class="hw-label" data-tone="muted">Dauer</dt><dd>2 Tage</dd></div></dl></body>',
      );
    const none = await measurePage(
      browser,
      targetFile(
        "zero-border.html",
        unruled(".hw-facts:not([data-variant]) > div { border: 0 solid red }"),
      ),
    );
    expect(none.findings).toEqual([]);
    const drawn = await measurePage(
      browser,
      targetFile(
        "drawn-border.html",
        unruled(".hw-facts:not([data-variant]) > div { border-top: 1px solid }"),
      ),
    );
    expect(drawn.findings.some((f) => f.element === "facts")).toBe(true);
  },
  limit(60_000),
);

test(
  "a setting the medium sets, or a property the element leaves to it, is no drift",
  async () => {
    const r = await measurePage(
      browser,
      targetFile(
        "setting.html",
        page(
          ".hw-card { --hw-card-pad: 3rem; font-size: 9pt } .hw-label { --hw-label-size: 9.5pt }",
        ),
      ),
    );
    expect(r.findings).toEqual([]);
  },
  limit(60_000),
);

test(
  "inside a brand corner every block takes the small corner; a brand corner there is red, hidden too",
  async () => {
    const nested = `<div class="hw-card"><pre class="hw-code">x</pre><div class="hw-callout">y</div><img style="border-radius: var(--radius-brand); width: 40px; height: 40px" alt=""></div>`;
    const r = await measurePage(browser, targetFile("nested.html", only(nested)));
    expect(r.findings).toEqual([]);
    const hard = await measurePage(
      browser,
      targetFile(
        "nested-hard.html",
        only(
          `<div class="hw-card"><div style="border-radius: 20px 5px; height: 40px">z</div></div><div class="hw-card" hidden><i style="border-radius: 20px 5px">h</i></div>`,
        ),
      ),
    );
    expect(hard.findings.map((f) => [f.element, f.got])).toEqual([
      ["corner", 'the brand corner inside div.hw-card "z"'],
      ["corner", 'the brand corner inside div.hw-card "h"'],
    ]);
  },
  limit(60_000),
);

// A build that rewrites color-mix() into rgba() (Lightning CSS) draws the same colour.
test(
  "the same colour in another notation is no drift, another colour is",
  async () => {
    const same = await measurePage(
      browser,
      targetFile(
        "notation.html",
        page(
          '[data-theme="dark"] .hw-card:not([data-variant]) { border-color: rgba(255, 255, 255, 0.15); background-color: rgba(255, 255, 255, 0.07) }',
        ),
      ),
    );
    expect(same.findings).toEqual([]);
    const other = await measurePage(
      browser,
      targetFile(
        "notation-drift.html",
        page(
          '[data-theme="dark"] .hw-card:not([data-variant]) { background-color: rgba(255, 255, 255, 0.12) }',
        ),
      ),
    );
    expect(other.findings.some((f) => f.element === "card")).toBe(true);
  },
  limit(60_000),
);

// A class whose rule is gone leaves its element unstyled, which no other check sees.
test(
  "a class brand once defined, or an hw-* class, that no loaded sheet defines is red",
  async () => {
    const buttons = `<button class="hw-button">Copy answers</button><button class="pick btn-secondary">Pick recommended</button><button class="btn-primary">Copy answers</button><span class="hw-buton">x</span><p class="flex mt-2 own">Utility and own classes</p><div data-hw-shell><span class="hw-shell-only">shell</span></div>`;
    const [bare, own, negated] = await Promise.all([
      measurePage(browser, targetFile("removed.html", only(buttons))),
      // Control: the shared element and a consumer's own rule for the old name pass.
      measurePage(
        browser,
        targetFile(
          "own.html",
          only(`${buttons}<style>.btn-primary, .btn-secondary, .hw-buton { color: red }</style>`),
        ),
      ),
      // A name only inside :not() styles nothing of its own.
      measurePage(
        browser,
        targetFile(
          "negated.html",
          only(`${buttons}<style>button:not(.btn-primary) { color: red }</style>`),
        ),
      ),
    ]);
    expect(bare.unstyled.map((u) => u.cls)).toEqual(["btn-secondary", "btn-primary", "hw-buton"]);
    expect(own.unstyled).toEqual([]);
    expect(negated.unstyled.map((u) => u.cls)).toEqual([
      "btn-secondary",
      "btn-primary",
      "hw-buton",
    ]);
  },
  limit(30_000),
);
