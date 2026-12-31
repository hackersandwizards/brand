import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transform } from "lightningcss";
import own from "../../package.json";
import { measurePage } from "../../scan/element-page";
import { open } from "../../scan/browser";
import { DEMOS } from "../../catalog/element-demos";
import { player } from "../../catalog/player-demo";
import { ROOT } from "../../scripts/git";
import { brand, browser, file, only, page, targetFile } from "./elements-fixtures";

// The nearest theme decides: a light slide inside a dark page draws its elements by day.
test(
  "a light subtree inside a dark one draws the day rule",
  async () => {
    const r = await measurePage(
      browser,
      targetFile(
        "nested.html",
        page().replace(
          "</body>",
          '<div data-theme="dark"><div data-theme="light"><div data-hw-sample class="hw-card">Tag</div><span class="hw-label">Tag</span></div></div></body>',
        ),
      ),
    );
    expect(r.findings).toEqual([]);
    const html = await browser.newPage();
    await html.goto(
      `file://${file("nested2.html", page().replace("</body>", '<div data-theme="dark"><div data-theme="light"><span id="probe" class="hw-label">Tag</span></div></div></body>'))}`,
    );
    const [day, probe] = await html.$eval("#probe", (probe) => {
      const ref = document.createElement("span");
      ref.className = "hw-label";
      document.body.append(ref);
      return [getComputedStyle(ref).color, getComputedStyle(probe).color];
    });
    await html.close();
    expect(probe).toBe(day);
  },
  limit(60_000),
);

// A cell takes no shadow root; a remove button's icon sizes by the pill, not the browser's button
// font, inside a 24 px target.
test(
  "an element in a table cell and a pill's remove button are measured",
  async () => {
    const r = await measurePage(
      browser,
      targetFile(
        "cell.html",
        page().replace(
          "</body>",
          '<table><tr><td class="hw-label">Zeitraum</td><td><span class="hw-pill">agentic<button type="button" class="hw-pill-remove" aria-label="Entfernen"></button></span></td></tr></table></body>',
        ),
      ),
    );
    expect(r.findings).toEqual([]);
    const page2 = await browser.newPage();
    await page2.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await page2.goto(`file://${file("cell2.html", page())}`);
    const [target, icon, pill] = await page2.$eval(".hw-pill-remove", (b) => {
      return [
        b.getBoundingClientRect().width,
        getComputedStyle(b, "::before").width,
        getComputedStyle(browserDefined(b.parentElement, "pill remove button parent")).fontSize,
      ];
    });
    await page2.close();
    expect([target, icon]).toEqual([24, pill]);
  },
  limit(60_000),
);

// The link's underline offset is in em: its reference reads the cell's 14 px, not the table's parent.
test(
  "a link in a smaller table cell is measured at the cell's size",
  async () => {
    const r = await measurePage(
      browser,
      targetFile(
        "cell-link.html",
        page().replace(
          "</body>",
          '<table style="font-size: 14px"><tr><td><a class="hw-link" href="#x">Agenda</a></td></tr></table></body>',
        ),
      ),
    );
    expect(r.findings).toEqual([]);
  },
  limit(60_000),
);

// A link a surface sizes itself, in a flex row, an icon link too, keeps its em lengths: they compare
// in em of each one's size, and a flex item's blockified display is the surface's.
test(
  "a link sized by its own class is measured in em of that size",
  async () => {
    const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/></svg>';
    const row = (offset = "") =>
      `<style>.own-size { font-size: 13px; ${offset} }</style><p style="display:flex"><a class="hw-link own-size" href="#y">Profil</a><a class="hw-link own-size" href="#z">${icon}Ada</a></p></body>`;
    const r = await measurePage(
      browser,
      targetFile("sized-link.html", page().replace("</body>", row())),
    );
    expect(r.findings).toEqual([]);
    // Control: the same links drawn 0.3em below the baseline fail.
    const drift = await measurePage(
      browser,
      targetFile(
        "sized-link-drift.html",
        page().replace("</body>", row("text-underline-offset: 0.3em;")),
      ),
    );
    expect(
      drift.findings.map(({ element, label, prop, got, want }) => ({
        element,
        label,
        prop,
        got,
        want,
      })),
    ).toEqual([
      {
        element: "link",
        label: 'a.hw-link "Profil"',
        prop: "text-underline-offset",
        got: "0.3em",
        want: "0.2em",
      },
      {
        element: "link",
        label: 'a.hw-link "Ada"',
        prop: "text-underline-offset",
        got: "0.3em",
        want: "0.2em",
      },
    ]);
  },
  limit(60_000),
);

test(
  "night is measured against the night rule",
  async () => {
    const r = await measurePage(
      browser,
      targetFile("night.html", page('[data-theme="dark"] .hw-pill { color: var(--color-ink) }')),
    );
    expect(r.findings.filter((f) => f.element === "pill").length).toBeGreaterThan(0);
  },
  limit(60_000),
);

// os 13 px, trainer hub 14 px, both dense.
test(
  "dense with data-hw-type=regular takes the expert set's regular text, dense alone 13 px",
  async () => {
    const p = await browser.newPage();
    const read = async (attrs: string) => {
      await p.goto(
        pathToFileURL(
          file(
            `type-${attrs.length}.html`,
            `<!doctype html><html ${attrs}><head><link rel="stylesheet" href="${brand("elements/scales.css")}"></head><body></body></html>`,
          ),
        ).href,
      );
      return p.evaluate(() => {
        const s = getComputedStyle(document.documentElement);
        return ["--text-ui", "--text-ui--line-height", "--text-micro"].map((v) =>
          s.getPropertyValue(v).trim(),
        );
      });
    };
    const expert = readFileSync(join(ROOT, "expert/expert.css"), "utf8");
    const regular = ["--text-ui", "--text-ui--line-height", "--text-micro"].map((v) =>
      defined(expert.match(new RegExp(`\\n\\s*${v}: ([^;]+);`))?.[1], `expert type value for ${v}`),
    );
    expect(await read('data-hw-scale="dense" data-hw-type="regular"')).toEqual(regular);
    expect(await read('data-hw-scale="dense"')).toEqual(["0.8125rem", "1.45", "0.6875rem"]);
    await p.close();
  },
  limit(60_000),
);

test(
  "the print button stands as tall as its text in the brand corner at paper size, a carded one in the small corner",
  async () => {
    const p = await browser.newPage();
    await open(
      p,
      pathToFileURL(
        file(
          "button-print.html",
          only(
            '<div data-hw-scale="print"><a class="hw-button" id="paper" href="#">Go</a><div class="hw-card"><a class="hw-button" id="carded-paper" href="#">Go</a></div></div><div data-hw-scale="screen"><a class="hw-button" id="screen" href="#">Go</a><div class="hw-card"><a class="hw-button" id="carded" href="#">Go</a></div></div>',
            "",
            ["tokens/print.css"],
          ),
        ),
      ).href,
    );
    const read = (id: string) =>
      p.$eval(`#${id}`, (e) => {
        const s = getComputedStyle(e);
        return [
          s.minHeight,
          s.fontSize,
          s.paddingTop,
          s.borderTopLeftRadius,
          s.borderTopRightRadius,
        ];
      });
    expect(await read("paper")).toEqual(["0px", "12.6667px", "4px", "16px", "4px"]);
    expect((await read("screen"))[3]).toBe("20px");
    expect((await read("carded"))[3]).toBe("5px");
    expect((await read("carded-paper")).slice(3)).toEqual(["4px", "4px"]);
    await p.setViewport({ width: 1280, height: 800 });
    expect((await read("paper"))[0]).toBe("0px");
    await p.close();
  },
  limit(60_000),
);

// Size scales with the medium, shape never: every sample draws the same corner kind and border on
// every scale and theme, and a brand corner is the medium's own, the card's.
test(
  "every element keeps one shape on every scale and theme",
  async () => {
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await open(p, pathToFileURL(file("shapes.html", page())).href);
    const shapes = await p.$$eval("section", (sections) =>
      sections.map((section) => {
        const corners = (s: CSSStyleDeclaration) =>
          [
            parseFloat(s.borderTopLeftRadius),
            parseFloat(s.borderTopRightRadius),
            parseFloat(s.borderBottomRightRadius),
            parseFloat(s.borderBottomLeftRadius),
          ] as const;
        const [card] = corners(
          getComputedStyle(
            browserDefined(
              section.querySelector(
                "[data-hw-tile='card'] > .hw-card, [data-hw-sample='card'] > .hw-card",
              ),
              "section card",
            ),
          ),
        );
        const profile = ([tl, tr, br, bl]: ReturnType<typeof corners>) => ({
          oppositeCornersMatch: [tl, tr].join("/") === [br, bl].join("/"),
          asymmetric: tl !== tr,
          usesCardRadii: tl === card,
          square: tl === 0,
          pill: tl > 999,
        });
        return [...section.querySelectorAll("[data-hw-tile], [data-hw-sample]")].flatMap((tile) =>
          [...tile.querySelectorAll("[class*='hw-']")].map((e, i) => {
            const s = getComputedStyle(e);
            const border = [
              s.borderTopStyle,
              s.borderRightStyle,
              s.borderBottomStyle,
              s.borderLeftStyle,
            ].join(" ");
            const name = [
              tile.getAttribute("data-hw-tile"),
              tile.getAttribute("data-hw-sample"),
            ].join("");
            const radii = corners(s);
            return {
              name,
              i,
              className: e.getAttribute("class"),
              shape: profile(radii),
              border,
              radii,
            };
          }),
        );
      }),
    );
    await p.close();
    const outline = (section: (typeof shapes)[number]) =>
      section.map(({ radii: _radii, shape, ...info }) => ({
        ...info,
        square: shape.square,
        pill: shape.pill,
        asymmetric: shape.asymmetric,
      }));
    expect(shapes.map(outline)).toEqual(
      Array<(typeof shapes)[number]>(8)
        .fill(defined(shapes[0], "first scale shape profile"))
        .map(outline),
    );
    const corners = shapes.flat();
    expect(corners.filter(({ shape }) => !shape.oppositeCornersMatch)).toEqual([]);
    const brandRatios = shapes.map((section) =>
      section.filter(({ shape }) => shape.asymmetric).map(({ radii }) => radii[0] / radii[1]),
    );
    expect(brandRatios).toEqual(
      Array<number[]>(8).fill(defined(brandRatios[0], "first scale corner ratios")),
    );
    const custom = corners.filter(({ shape }) => shape.asymmetric);
    expect(custom.filter(({ shape }) => !shape.usesCardRadii)).toEqual([]);
  },
  limit(60_000),
);

// Typography's prose rules come in a later layer than the elements: its link weight and list
// indent must lose to the prose block, and the same values written unlayered must turn it red.
test(
  "the prose block's links and lists hold against Typography's layer",
  async () => {
    const typography =
      "@layer utilities { .prose :where(a) { color: #111; font-weight: 500 } .prose :where(ul, ol) { padding-inline-start: 1.625em } }";
    const html = (css: string) =>
      only(
        `<style>${css}</style><div data-hw-tile="prose" data-hw-version="${own.version}">${defined(DEMOS.prose, "prose demo").replace('class="hw-prose"', 'class="prose hw-prose"')}</div>`,
      );
    const clean = await measurePage(browser, targetFile("prose-typography.html", html(typography)));
    expect(clean.findings).toEqual([]);
    for (const [drift, want] of [
      [".prose.hw-prose a:not(.not-prose) { font-weight: 500 }", "a font-weight"],
      [".prose.hw-prose ul:not(.not-prose) { padding-inline-start: 1.625em }", "ul padding-left"],
      [".prose.hw-prose ol:not(.not-prose) { padding-inline-start: 1.625em }", "ol padding-left"],
    ] as const) {
      const r = await measurePage(browser, targetFile("prose-drift.html", html(drift)));
      expect(
        r.findings.map(
          (f) => `${f.label.slice(f.label.lastIndexOf('" ') + 2).split(":")[0]} ${f.prop}`,
        ),
      ).toContain(want);
    }
  },
  limit(60_000),
);

test(
  "a keycap leaves a line of UI text as high as an inline keycap does, in the screen, dense and print scales",
  async () => {
    const p = await browser.newPage();
    const text = (style = "") =>
      `<p style="width:16rem;font:400 0.875rem/1.5 var(--font-sans)">Mit ${["/", "⌘", "K", "Esc"].map((k) => `<kbd class="hw-kbd"${style}>${k}</kbd>`).join(" ")} öffnen Suche und Befehle, schließen sie und springen zurück.</p>`;
    const body = ["screen", "dense", "print"]
      .map(
        (scale) =>
          `<div data-hw-scale="${scale}">${text()}${text(' style="display:inline"')}</div>`,
      )
      .join("");
    await open(p, pathToFileURL(file("kbd-line.html", only(body, "", ["tokens/fonts.css"]))).href);
    await p.evaluate(() => document.fonts.ready);
    const lines = await p.evaluate(() =>
      [...document.querySelectorAll("div")].map((d) =>
        [...d.querySelectorAll("p")].map((q) => q.getBoundingClientRect().height),
      ),
    );
    await p.close();
    for (const [keycap, inline] of lines)
      expect(keycap).toBe(defined(inline, "inline keycap height"));
  },
  limit(60_000),
);

// The cascade layers' order is declared by every brand file that opens one, so a surface loading
// the elements before the text base still lets the element win over the heading's weight.
test(
  "a label on a heading keeps its weight whichever brand file loads first",
  async () => {
    const heading = `<div data-hw-tile="label" data-hw-version="${own.version}"><h2 class="hw-label">Kurs</h2></div>`;
    // The label owns its weight, so a heading's 700 over the reference's 500 is a finding.
    const measure = (name: string, sheets: readonly string[]) =>
      measurePage(
        browser,
        targetFile(
          name,
          `<!doctype html><html><head>${sheets.map((f) => `<link rel="stylesheet" href="${brand(f)}">`).join("")}</head><body>${heading}</body></html>`,
        ),
      );
    for (const [name, order] of [
      [
        "layers-elements-first.html",
        ["generated/tokens.root.css", "elements/elements.css", "tokens/text-base.css"],
      ],
      [
        "layers-label-first.html",
        ["generated/tokens.root.css", "elements/label.css", "tokens/text-base.css"],
      ],
      [
        "layers-base-first.html",
        ["generated/tokens.root.css", "tokens/text-base.css", "elements/elements.css"],
      ],
    ] as const) {
      const r = await measure(name, order);
      expect([name, r.findings]).toEqual([name, []]);
      expect(r.seen).toEqual(["label"]);
    }
  },
  limit(60_000),
);

test(
  "toasts stack at the bottom centre; on a phone data-place=top holds them at the top",
  async () => {
    const body = `<div class="hw-toasts" data-place="top"><div class="hw-toast"><span class="hw-toast-text">Gespeichert</span></div></div>`;
    const url = pathToFileURL(file("toasts.html", only(body))).href;
    const where = async (width: number) => {
      const p = await browser.newPage();
      await p.setViewport({ width, height: 800 });
      await open(p, url);
      const r = await p.$eval(".hw-toast", (t) => {
        const { left, top, bottom, width } = t.getBoundingClientRect();
        return { left, top, bottom, width };
      });
      await p.close();
      return r;
    };
    const wide = await where(1280);
    expect(Math.abs(wide.left + wide.width / 2 - 640)).toBeLessThan(1);
    expect(wide.bottom).toBeGreaterThan(700);
    expect(wide.width).toBeLessThan(200);
    expect((await where(390)).top).toBeLessThan(100);
  },
  limit(30_000),
);

// Markdown rendered into a card: its top-level running text takes the measure in its own em, a
// list in a list item, a block holding code or a table, a heading and a utility keep their own.
test(
  "hw-measure gives a container's running text the measure and nothing else",
  async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    const body = `<style>@layer utilities { .max-w-none { max-width: none } }</style><div class="hw-measure" style="font-size:16px"><h2>H</h2><p>P</p><p style="font-size:12px">Small</p><ul><li>U<ol><li>N</li></ol></li></ul><ol><li>O</li></ol><dl><dt>T</dt><dd>D</dd></dl><blockquote>Q</blockquote><blockquote class="hw-quote">Q</blockquote><ul><li><pre>code</pre></li></ul><blockquote><table><tr><td>T</td></tr></table></blockquote><p class="max-w-none">Own</p><div><p>Nested</p></div></div>`;
    await page.goto(pathToFileURL(file("measure.html", only(body))).href);
    const widths = await page.$$eval(".hw-measure *:is(h2, p, ul, ol, dl, blockquote)", (els) =>
      els.map((el) => `${el.tagName} ${getComputedStyle(el).maxWidth}`),
    );
    expect(widths).toEqual([
      "H2 none",
      "P 528px",
      "P 396px",
      "UL 528px",
      "OL none",
      "OL 528px",
      "DL 528px",
      "BLOCKQUOTE 528px",
      "BLOCKQUOTE 528px",
      "UL none",
      "BLOCKQUOTE none",
      "P none",
      "P none",
    ]);
    const h2 = await page.$eval(".hw-measure h2", (el) => getComputedStyle(el).fontSize);
    expect(h2).toBe("24px");
    await page.close();
  },
  limit(60_000),
);

// A list holding a code block, a table or a picture in one item keeps the measure in the others:
// each ends where an item of the same list without one ends. Border-box, as under Tailwind.
test(
  "one wide list item leaves its siblings at the measure",
  async () => {
    const p = await browser.newPage();
    await p.setViewport({ width: 1440, height: 900 });
    const lists = ["ul", "ol"]
      .map(
        (l) =>
          `<${l}><li>One</li><li>Two</li></${l}><${l}><li>One</li><li><pre>code</pre></li><li>Four</li></${l}>`,
      )
      .join("");
    const body = `<style>* { box-sizing: border-box } body { margin: 0 } ul { padding: 0 }</style><div class="prose hw-prose" style="font-size:16px">${lists}</div><div class="hw-measure" style="font-size:16px;width:768px">${lists}</div>`;
    await open(p, pathToFileURL(file("wide-item.html", only(body))).href);
    const rights = await p.$$eval(":is(.hw-prose, .hw-measure) > *", (lists) =>
      lists.map((l) => [...l.children].map((li) => Math.round(li.getBoundingClientRect().right))),
    );
    await p.close();
    const [ul, wideUl, ol, wideOl, mUl, mWideUl] = rights;
    const firstUl = defined(ul?.[0], "first prose unordered item edge");
    const firstOl = defined(ol?.[0], "first prose ordered item edge");
    const firstMeasureUl = defined(mUl?.[0], "first measure unordered item edge");
    expect(wideUl).toEqual([firstUl, 768, firstUl]);
    expect(wideOl).toEqual([firstOl, 768, firstOl]);
    expect(firstUl).toBe(528);
    expect(mWideUl).toEqual([firstMeasureUl, 768, firstMeasureUl]);
  },
  limit(60_000),
);

// A priority's figures are tabular, so a column of P0 to P4 pills holds one width.
test(
  "the priority pills are one width",
  async () => {
    const p = await browser.newPage();
    const body = [0, 1, 2, 3, 4]
      .map((n) => `<span class="hw-pill" data-priority="${n}">P${n}</span>`)
      .join(" ");
    await open(p, pathToFileURL(file("priority.html", only(body, "", ["tokens/fonts.css"]))).href);
    await p.evaluate(() => document.fonts.ready);
    const widths = await p.$$eval(".hw-pill", (els) =>
      els.map((el) => el.getBoundingClientRect().width),
    );
    await p.close();
    expect(new Set(widths).size).toBe(1);
  },
  limit(60_000),
);

test("a scroll-driven animation survives a minifier without browser targets: longhands only", () => {
  for (const f of ["generated/elements.css", "expert/header.css"]) {
    const code = readFileSync(join(ROOT, f));
    const out = transform({ filename: f, code, minify: true }).code.toString();
    expect(out).toContain("animation-timeline:");
    // The shorthand cannot set a timeline: Chrome drops the whole declaration.
    expect([...out.matchAll(/animation:[^;}]*(scroll|view)\(/g)]).toEqual([]);
  }
});

// The slide is the largest that fits, whatever stands beside it; a narrow player keeps slide and
// controls above the list, and no control leaves its column, both lists open at the breakpoint too.
test(
  "a player sets its lists beside the slide when wide and under the controls when narrow",
  async () => {
    const url = pathToFileURL(
      file(
        "player.html",
        only(
          `<div data-hw-scale="dense" data-hw-type="regular">${player({ open: ["contents", "transcript"] })}</div>`,
        ),
      ),
    ).href;
    const layout = async (style: string, scale = "dense") => {
      const p = await browser.newPage();
      await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
      await p.setViewport({ width: 1500, height: 900 });
      await open(p, url);
      const got = await p.$eval(
        ".hw-player",
        (player, css, scale) => {
          (player as HTMLElement).style.cssText = css;
          player.parentElement?.setAttribute("data-hw-scale", scale);
          const rect = (q: string) =>
            browserDefined(player.querySelector(q), q).getBoundingClientRect();
          const [slide, main] = [rect(".hw-player-slide"), rect(".hw-player-main")];
          const [start, end] = [
            rect('.hw-player-panel[data-side="start"]'),
            rect(".hw-player-panel:not([data-side])"),
          ];
          return {
            slide: [Math.round(slide.width), Math.round(slide.height)],
            beside: Math.min(slide.left - start.right, end.left - slide.right) >= 0,
            under: Math.min(start.top - main.bottom, end.top - start.bottom) >= 0,
            outside: [...player.querySelectorAll(".hw-player-controls button:not([role])")]
              .filter((button) => {
                const { left, right } = button.getBoundingClientRect();
                return Math.min(left - main.left, main.right - right) < 0;
              })
              .map((button) => button.textContent),
          };
        },
        style,
        scale,
      );
      await p.close();
      return got;
    };
    const wide = { beside: true, under: false, outside: [] };
    expect(await layout("width: 1440px; --hw-player-height: 760px")).toEqual({
      ...wide,
      slide: [848, 477],
    });
    expect(await layout("width: 896px; --hw-player-height: 760px")).toEqual({
      ...wide,
      slide: [304, 171],
    });
    expect((await layout("width: 896px; --hw-player-height: 760px", "screen")).outside).toEqual([]);
    expect(await layout("width: 390px")).toEqual({
      slide: [390, 219],
      beside: false,
      under: true,
      outside: [],
    });
  },
  limit(60_000),
);

// However short the player, the end card and the controls can be scrolled to, down to the last
// button of each.
test(
  "a short player keeps every button of its end card and controls reachable",
  async () => {
    const hidden = async (height: number, state: "playing" | "ended") => {
      const p = await browser.newPage();
      await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
      await p.setViewport({ width: 1000, height: 900 });
      const html = player({ state, open: ["transcript"] }).replace(
        'class="hw-player"',
        `class="hw-player" style="--hw-player-height: ${height}px; width: 896px"`,
      );
      const page = file(
        `short-player-${height}.html`,
        only(`<div data-hw-scale="dense" data-hw-type="regular">${html}</div>`),
      );
      await open(p, pathToFileURL(page).href);
      const out = await p.$eval(".hw-player", (player) => {
        const box = player.getBoundingClientRect();
        const buttons = player.querySelectorAll(
          ".hw-player-end button, .hw-player-controls button:not([role])",
        );
        return [...buttons]
          .filter((button) => {
            button.scrollIntoView({ block: "nearest" });
            const { left, right, top, bottom } = button.getBoundingClientRect();
            const seen = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
            const room = Math.min(top - box.top, box.bottom - bottom);
            return [button.contains(seen), room >= -1].includes(false);
          })
          .map((button) => button.outerHTML);
      });
      await p.close();
      return out;
    };
    expect(await hidden(400, "ended")).toEqual([]);
    expect(await hidden(320, "playing")).toEqual([]);
  },
  limit(30_000),
);

// Slide and controls stay in view only where the page asks for it (data-sticky): in a low scrolling
// pane they would cover the list for good.
test(
  "a narrow player in a low scrolling pane leaves its list in view",
  async () => {
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await p.setViewport({ width: 1000, height: 900 });
    const sticky = player({ open: ["transcript"] });
    const pane = (html: string, height: number) =>
      `<div class="pane" data-hw-scale="dense" style="height: ${height}px; width: 390px; overflow: auto">${html}</div>`;
    const page = file(
      "sticky-player.html",
      only(pane(sticky.replace(" data-sticky", ""), 400) + pane(sticky, 700)),
    );
    await open(p, pathToFileURL(page).href);
    const covered = await p.$$eval(".pane", (panes) =>
      panes.map((pane) => {
        pane.scrollIntoView();
        pane.scrollTop = pane.scrollHeight;
        const main = browserDefined(pane.querySelector(".hw-player-main"), "main part");
        return main.getBoundingClientRect().bottom > pane.getBoundingClientRect().top;
      }),
    );
    expect(covered).toEqual([false, true]);
    await p.close();
  },
  limit(30_000),
);

// One sentence with a search hit wraps as one text, not as columns around the mark.
test(
  "a hit marked in a transcript line leaves the sentence one running text",
  async () => {
    const p = await browser.newPage();
    await open(
      p,
      pathToFileURL(
        file(
          "transcript-hit.html",
          only(
            '<nav class="hw-nav" data-variant="lines"><button type="button">The <mark>motor</mark>, new.</button></nav>',
          ),
        ),
      ).href,
    );
    const gap = await p.$eval(".hw-nav button", (button) => {
      const [hit, after] = [document.createRange(), document.createRange()];
      for (const range of [hit, after]) range.selectNodeContents(button);
      hit.setStart(button, 1);
      hit.setEnd(button, 2);
      after.setStart(button, 2);
      return after.getBoundingClientRect().left - hit.getBoundingClientRect().right;
    });
    expect(gap).toBeCloseTo(0, 0);
    await p.close();
  },
  limit(30_000),
);

// A narrow player stretches its worded controls across their row, which is no drift; a width set on
// one is.
test(
  "the element check passes a stretched worded control and reports one with a width of its own",
  async () => {
    const narrow = (html: string) =>
      measurePage(
        browser,
        targetFile(
          "narrow-player.html",
          only(`<div data-hw-scale="dense" style="width: 390px">${html}</div>`),
        ),
      );
    expect((await narrow(player())).findings).toEqual([]);
    const drifted = await narrow(
      '<button type="button" class="hw-icon-button" data-text style="width: 20px">Transcript</button>',
    );
    expect(drifted.findings).toMatchObject([
      { element: "icon-button", prop: "width", got: "20px", want: "auto" },
    ]);
    const control = '<button type="button" class="hw-icon-button" data-text>Transcript</button>';
    const styled = async (rule: string) =>
      (await narrow(`<style>${rule}</style><div>${control}</div>`)).findings;
    expect(await styled("button:last-child { width: 200px }")).toMatchObject([
      { element: "icon-button", prop: "width", got: "200px", want: "auto" },
    ]);
    expect(await styled("button:not(:last-child) { width: 200px }")).toEqual([]);
    expect(await styled("button { min-width: 200px }")).toMatchObject([
      { element: "icon-button", prop: "min-width", got: "200px" },
    ]);
  },
  limit(60_000),
);

// A page that sets no scale gets the touch target too.
test(
  "a navigation row reaches the touch target without a scale, and keeps its height with a mouse",
  async () => {
    const url = pathToFileURL(
      file(
        "nav-rows.html",
        only(
          `<nav class="hw-nav"><a href="#">One</a></nav>${["dense", "stage"].map((scale) => `<nav class="hw-nav" data-hw-scale="${scale}"><a href="#">One</a></nav>`).join("")}`,
        ),
      ),
    ).href;
    const rows = async (touch: boolean) => {
      const context = await browser.createBrowserContext();
      const p = await context.newPage();
      await p.setViewport({ width: 390, height: 844, hasTouch: touch, isMobile: touch });
      await open(p, url);
      const floors = await p.$$eval("a", (links) =>
        links.map((link) => link.getBoundingClientRect().height >= 44),
      );
      await context.close();
      return floors;
    };
    expect(await rows(true)).toEqual([true, true, false]);
    expect(await rows(false)).toEqual([false, false, false]);
  },
  limit(30_000),
);

// A wide player grows past the height it is given rather than scroll or cut its own parts: the page
// scrolls. In full screen there is no page, so there the player scrolls.
test.each(
  [896, 1440].flatMap((width) =>
    ["initial", "200px", "320px", "360px", "400px", "440px", "480px", "520px", "760px"].map(
      (height) => [width, height] as const,
    ),
  ),
)(
  "a player %i px wide shows every part and the whole seek preview at the height %j",
  async (width, height) => {
    const context = await browser.createBrowserContext();
    const p = await context.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await p.setViewport({ width: 1500, height: 900 });
    const html = player({ preview: true, open: ["transcript"] }).replace(
      'class="hw-player"',
      `class="hw-player" style="width: ${width}px; --hw-player-height: ${height}"`,
    );
    const page = file(
      "wide-player.html",
      only(
        `<style>.hw-player-panel nav { min-height: 1000px }</style><div data-hw-scale="dense" data-hw-type="regular">${html}</div>`,
      ),
    );
    await open(p, pathToFileURL(page).href);
    const layout = await p.$eval(".hw-player", (player) => {
      const part = (q: string) => browserDefined(player.querySelector(q), q);
      const main = part(".hw-player-main");
      main.scrollTop = main.scrollHeight;
      const box = player.getBoundingClientRect();
      const panel = part(".hw-player-panel:not([hidden])");
      return {
        outside: [...player.querySelectorAll(".hw-range-tip, .hw-range, .hw-player-main > *")]
          .filter((el) => {
            const { top, bottom } = el.getBoundingClientRect();
            return Math.min(top - box.top, box.bottom - bottom) < 0;
          })
          .map((el) => el.className),
        scrolled: main.scrollTop,
        picture: part(".hw-range-tip svg").getBoundingClientRect().height > 0,
        listScrolls: panel.scrollHeight > panel.clientHeight,
        listFills: Math.round(panel.getBoundingClientRect().height - box.height),
      };
    });
    expect(layout).toEqual({
      outside: [],
      scrolled: 0,
      picture: true,
      listScrolls: true,
      listFills: 0,
    });
    await context.close();
  },
  limit(30_000),
);

test(
  "a wide player without a height draws its slide large, its lists open or closed",
  async () => {
    const context = await browser.createBrowserContext();
    const p = await context.newPage();
    await p.setViewport({ width: 1440, height: 900 });
    const page = file(
      "auto-height-player.html",
      only(
        `<style>body { margin: 0 }</style><div data-hw-scale="dense">${player({ open: [] })}${player({ open: ["transcript"] })}</div>`,
      ),
    );
    await open(p, pathToFileURL(page).href);
    const slides = await p.$$eval(".hw-player-slide", (all) =>
      all.map((slide) => Math.round(slide.getBoundingClientRect().width)),
    );
    expect(slides[0]).toBeGreaterThan(1000);
    expect(slides[1]).toBeGreaterThan(1000);
    const overflow = await p.$$eval(".hw-player-main", (all) =>
      all.map((main) => main.scrollHeight - main.clientHeight),
    );
    expect(overflow).toEqual([0, 0]);
    await context.close();
  },
  limit(30_000),
);

test(
  "a hidden player stays hidden",
  async () => {
    const context = await browser.createBrowserContext();
    const p = await context.newPage();
    const html = player().replace('class="hw-player"', 'class="hw-player" hidden');
    await open(p, pathToFileURL(file("hidden-player.html", only(html))).href);
    expect(await p.$eval(".hw-player", (player) => getComputedStyle(player).display)).toBe("none");
    await context.close();
  },
  limit(30_000),
);

test.each([480, 900])(
  "a wide player fills a full screen %i px high, whatever its height on the page, and scrolls a low one",
  async (screen) => {
    const context = await browser.createBrowserContext();
    const p = await context.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await p.setViewport({ width: 1000, height: screen });
    const html = player({ open: ["transcript"] }).replace(
      'class="hw-player"',
      'class="hw-player" style="--hw-player-height: 600px"',
    );
    const page = file(
      `full-screen-${screen}.html`,
      only(`<div data-hw-scale="dense">${html}</div>`),
    );
    await open(p, pathToFileURL(page).href);
    const height = () =>
      p.$eval(".hw-player-body", (body) => Math.round(body.getBoundingClientRect().height));
    expect(await height()).toBe(600);
    await p.evaluate(() => {
      document.addEventListener("click", () => {
        void document.querySelector(".hw-player")?.requestFullscreen();
      });
    });
    await p.mouse.click(300, 50);
    await p.waitForFunction(() => document.fullscreenElement !== null);
    const last = await p.$eval(".hw-player", (player) => {
      const button = browserDefined(
        [...player.querySelectorAll(".hw-player-controls button")].at(-1),
        "last button",
      );
      button.scrollIntoView();
      return { below: button.getBoundingClientRect().bottom > innerHeight, screen: innerHeight };
    });
    expect(last.below).toBe(false);
    expect(await height()).toBeGreaterThanOrEqual(last.screen);
    const least = await p.$eval(".hw-player-body", (body) => getComputedStyle(body).minHeight);
    expect(least).toBe(`${last.screen}px`);
    await context.close();
  },
  limit(30_000),
);

/** The player as a page of its own on a phone or with a mouse, its box's corners in whole pixels. */
async function playerPage(
  [width, height]: readonly [number, number],
  sample: Parameters<typeof player>[0],
  { touch = true, column = "100%" } = {},
) {
  const context = await browser.createBrowserContext();
  const p = await context.newPage();
  await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
  await p.setViewport({ width, height, hasTouch: touch, isMobile: touch });
  const page = file(
    `player-page-${width}-${height}.html`,
    only(
      `<meta name="viewport" content="width=device-width"><style>body { margin: 0 }</style><div data-hw-scale="dense" data-hw-type="regular" style="width: ${column}">${player(sample)}</div>`,
    ),
  );
  await open(p, pathToFileURL(page).href);
  const box = (part: string) =>
    p.$eval(part, (el) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return [left, top, right, bottom].map(Math.round);
    });
  /** What a tap on the middle of `part` meets. */
  const under = (part: string) =>
    p.$eval(part, (el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      const met = document.elementFromPoint(left + width / 2, top + height / 2);
      return browserDefined(met, "element under the tap").closest("button, .hw-player-slide")
        ?.className;
    });
  const fillScreen = async () => {
    await p.evaluate(() => {
      document.addEventListener("click", () => {
        void document.querySelector(".hw-player")?.requestFullscreen();
      });
    });
    // Its top corner: in the lowest windows the controls cover its middle.
    await p.click(".hw-player-slide", { offset: { x: 20, y: 20 } });
    await p.waitForFunction(() => document.fullscreenElement !== null);
  };
  return { p, box, under, fillScreen, close: () => context.close() };
}
const CAPTIONS = '[data-group="tools"] > [aria-pressed]';

test.each([
  [[844, 390], [75, 0, 769, 390], 297],
  [[844, 330], [129, 0, 715, 330], 237],
  [[667, 330], [40, 0, 627, 330], 193],
  [[932, 430], [84, 0, 848, 430], 337],
] as const)(
  "in a low window of %j the slide takes the height, caption and controls over it while paused",
  async (window, slide, controls) => {
    const [width, height] = window;
    const paused = await playerPage(window, { state: "paused" });
    expect(await paused.box(".hw-player-slide")).toEqual(slide);
    expect(await paused.box(".hw-player-bar")).toEqual([0, controls, width, height]);
    expect((await paused.box(".hw-player-caption"))[3]).toBe(controls - 8);
    expect((await paused.box(".hw-player-panel"))[1]).toBe(height);
    expect(await paused.under(CAPTIONS)).toBe("hw-icon-button");
    await paused.close();
  },
  limit(30_000),
);

test.each([
  [
    [844, 390],
    [75, 0, 769, 390],
  ],
  [
    [844, 330],
    [129, 0, 715, 330],
  ],
  [
    [667, 330],
    [40, 0, 627, 330],
  ],
  [
    [932, 430],
    [84, 0, 848, 430],
  ],
] as const)(
  "in a low window of %j the slide keeps its place while it plays, the caption at its lower edge",
  async (window, slide) => {
    const [, height] = window;
    const playing = await playerPage(window, { state: "playing" });
    expect(await playing.box(".hw-player-slide")).toEqual(slide);
    expect((await playing.box(".hw-player-caption"))[3]).toBe(height - 8);
    expect(await playing.under(".hw-player-caption")).toBe("hw-player-slide");
    await playing.close();
  },
  limit(30_000),
);

const barOpacity = (p: Awaited<ReturnType<typeof playerPage>>["p"]) =>
  p.$eval(".hw-player-bar", (bar) => getComputedStyle(bar).opacity);

test(
  "in a low window the controls hide while it plays, from sight and from a tap",
  async () => {
    const { p, under, close } = await playerPage([844, 390], { state: "playing" });
    expect(await barOpacity(p)).toBe("0");
    expect(await under(CAPTIONS)).toBe("hw-player-slide");
    await p.tap(".hw-player-slide");
    expect(await barOpacity(p)).toBe("0");
    await close();
  },
  limit(30_000),
);

test(
  "in a low window a key that reaches the hidden controls shows them",
  async () => {
    const { p, under, close } = await playerPage([844, 390], { state: "playing" });
    await p.keyboard.press("Tab");
    expect(await p.evaluate(() => document.activeElement?.className)).toBe("hw-range");
    expect(await barOpacity(p)).toBe("1");
    expect(await under(CAPTIONS)).toBe("hw-icon-button");
    await close();
  },
  limit(30_000),
);

test(
  "in a low window a mouse over the playing player shows the controls",
  async () => {
    const { p, under, close } = await playerPage(
      [844, 390],
      { state: "playing" },
      { touch: false },
    );
    expect(await barOpacity(p)).toBe("0");
    await p.mouse.move(400, 100);
    expect(await barOpacity(p)).toBe("1");
    expect(await under(CAPTIONS)).toBe("hw-icon-button");
    await close();
  },
  limit(30_000),
);

test.each([
  [844, 390],
  [844, 330],
  [667, 330],
] as const)(
  "in a low window of %i by %i the end card and the controls stand whole, one above the other",
  async (width, height) => {
    const { p, close } = await playerPage([width, height], { state: "ended" });
    const hidden = await p.$$eval(
      ".hw-player-end > *, .hw-player-end button, .hw-player-controls button:not([role])",
      (parts) =>
        parts
          .filter((part) => {
            const { left, top, width, bottom } = part.getBoundingClientRect();
            const seen = [top + 1, bottom - 1].map((y) =>
              part.contains(document.elementFromPoint(left + width / 2, y)),
            );
            return seen.includes(false);
          })
          .map((part) => part.outerHTML),
    );
    expect(hidden).toEqual([]);
    await close();
  },
  limit(30_000),
);

test.each([
  ["480px", [0, 0, 480, 270], 270],
  ["620px", [0, 0, 620, 349], 171],
] as const)(
  "a player in an article's column of %s stays in it in a low window",
  async (column, slide, caption) => {
    const { box, close } = await playerPage([844, 390], { state: "paused" }, { column });
    expect(await box(".hw-player-slide")).toEqual(slide);
    expect((await box(".hw-player-caption"))[1]).toBe(caption);
    await close();
  },
  limit(30_000),
);

test(
  "in a low window a slide laid out larger and scaled down leaves the controls in view",
  async () => {
    const { p, box, close } = await playerPage([932, 430], { state: "paused" });
    await p.$eval(".hw-player-slide", (slide) => {
      slide.innerHTML = `<div style="width: 1440px; height: 810px; transform: scale(${430 / 810}); transform-origin: 0 0"></div>`;
    });
    expect((await box(".hw-player-slide"))[3]).toBe(430);
    expect((await box(".hw-player-bar"))[3]).toBe(430);
    await close();
  },
  limit(30_000),
);

test(
  "a player that fills a low screen keeps the slide, the caption and the hidden controls",
  async () => {
    const { p, box, under, fillScreen, close } = await playerPage([667, 390], { state: "playing" });
    await fillScreen();
    const [width, height] = await p.evaluate(() => [innerWidth, innerHeight] as const);
    expect(await box(".hw-player-main")).toEqual([0, 0, width, height]);
    expect((await box(".hw-player-caption"))[3]).toBe(height - 8);
    expect(await under(CAPTIONS)).not.toBe("hw-icon-button");
    await close();
  },
  limit(30_000),
);

// The preview covers the caption while a pointer or a key seeks, and stands inside the player.
test.each([
  [1440, 900],
  [390, 844],
  [320, 640],
  [844, 330],
  [667, 330],
  [576, 324],
] as const)(
  "the seek preview stands directly above the time line in a window of %i by %i",
  async (width, height) => {
    const { p, box, close } = await playerPage([width, height], { state: "paused", preview: true });
    const visible = await p.$eval(".hw-range-tip", (tip) =>
      tip.checkVisibility({ opacityProperty: true }),
    );
    expect(visible).toBe(true);
    const [left = NaN, top, right, bottom] = await box(".hw-range-tip");
    const [, line] = await box(".hw-range");
    expect(bottom).toBe(line);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(width);
    await close();
  },
  limit(30_000),
);

test.each([
  [667, 330],
  [844, 330],
  [640, 240],
  [667, 260],
  [1000, 240],
] as const)(
  "a seek preview with a long title stays inside a player of %i by %i, on the page and in full screen",
  async (width, height) => {
    const { p, box, fillScreen, close } = await playerPage([width, height], {
      state: "paused",
      preview: true,
    });
    await p.$eval(".hw-range-tip", (tip) => {
      tip.append(" and how to introduce continuous delivery without changing every team at once");
    });
    expect((await box(".hw-range-tip"))[1]).toBeGreaterThanOrEqual(0);
    await fillScreen();
    expect((await box(".hw-range-tip"))[1]).toBeGreaterThanOrEqual(0);
    await close();
  },
  limit(30_000),
);

test.each([
  [844, 479, false],
  [844, 480, true],
  [390, 844, true],
] as const)(
  "the seek preview in a window of %i by %i shows its picture: %s",
  async (width, height, picture) => {
    const { p, close } = await playerPage([width, height], { state: "paused", preview: true });
    expect(await p.$eval(".hw-range-tip svg", (svg) => svg.checkVisibility())).toBe(picture);
    await close();
  },
  limit(30_000),
);

test.each(["16:9", "3:2", "4:3", "9:16"])(
  "a wide player with its captions off has room for the seek preview of a %s slide at its least height",
  async (ratio) => {
    const { p, box, close } = await playerPage([896, 900], { preview: true });
    await p.addStyleTag({ content: ".hw-player { --hw-player-height: 0px }" });
    await p.$eval(".hw-player-caption", (caption) => caption.toggleAttribute("hidden", true));
    await p.$eval(
      ".hw-range-tip svg",
      (svg, box) => {
        svg.setAttribute("viewBox", box);
      },
      `0 0 ${ratio.replace(":", " ")}`,
    );
    // The scale with the largest words in the preview.
    await p.$eval("[data-hw-scale]", (el) => el.setAttribute("data-hw-scale", "stage"));
    expect((await box(".hw-range-tip"))[1]).toBeGreaterThanOrEqual(0);
    await close();
  },
  limit(30_000),
);

test(
  "the player sample's caption stands on two lines on the narrowest phone",
  async () => {
    const context = await browser.createBrowserContext();
    const p = await context.newPage();
    await p.setViewport({ width: 320, height: 800 });
    const page = file(
      "narrow-caption.html",
      only(
        `<div data-hw-scale="dense" style="margin: -8px; font-family: var(--font-sans)">${player()}</div>`,
        "",
        ["tokens/fonts.css"],
      ),
    );
    await open(p, pathToFileURL(page).href);
    const caption = await p.$eval(".hw-player-caption", async (caption) => {
      const [family = ""] = getComputedStyle(caption).fontFamily.split(",");
      const faces = await document.fonts.load(`16px ${family}`);
      const text = document.createRange();
      text.selectNodeContents(caption);
      return {
        family,
        loaded: faces.length,
        lines: text.getClientRects().length,
      };
    });
    expect(caption).toEqual({ family: '"Inter Variable"', loaded: 1, lines: 2 });
    await context.close();
  },
  limit(30_000),
);

// What the icon button and the navigation list draw for the player reaches no markup that does not
// ask for it.
test(
  "a number in an icon and a marked word keep their look unless the element is told",
  async () => {
    const p = await browser.newPage();
    const icon = '<svg viewBox="0 0 24 24"><text x="12" y="15">10</text></svg>';
    const page = file(
      "opt-in.html",
      only(
        `<button class="hw-icon-button" aria-label="A">${icon}</button><button class="hw-icon-button" data-number aria-label="B">${icon}</button><mark>x</mark><nav class="hw-nav"><a href="#"><mark>x</mark></a></nav><nav class="hw-nav" data-variant="lines"><a href="#"><mark>x</mark></a></nav>`,
      ),
    );
    await open(p, pathToFileURL(page).href);
    expect(
      await p.$$eval("svg", (icons) => icons.map((icon) => icon.getBoundingClientRect().width)),
    ).toEqual([20, 28]);
    const marks = await p.$$eval("mark", (all) =>
      all.map((mark) => {
        const { color, backgroundColor } = getComputedStyle(mark);
        return `${color} ${backgroundColor}`;
      }),
    );
    expect(marks[1]).toBe(marks[0]);
    expect(marks[2]).not.toBe(marks[0]);
    const [hit, line] = await p.$eval(".hw-nav[data-variant] a", (link) =>
      [...link.children, link].map((el) => getComputedStyle(el).color),
    );
    expect(hit).not.toBe(line);
    await p.close();
  },
  limit(30_000),
);

test(
  "a disabled icon button keeps its look under the pointer, a value its width as it changes",
  async () => {
    const p = await browser.newPage();
    const looks = ["", 'data-variant="quiet"', 'data-on="picture"', 'data-tone="danger"'];
    const buttons = ["disabled", 'aria-disabled="true"']
      .flatMap((off) => looks.map((look) => `${off} ${look}`))
      .flatMap((set) => [set, `${set} data-hw-hover`])
      .map((set) => `<button class="hw-icon-button" ${set}>x</button>`)
      .join("");
    const speeds = ["1×", "1.25×"]
      .map((speed) => `<button class="hw-icon-button" data-text>${speed}</button>`)
      .join("");
    const page = file(
      "disabled.html",
      only(
        `<style>:root { font-size: 20px }</style>${["light", "dark"].map((theme) => `<div data-theme="${theme}">${buttons}</div>`).join("")}<p data-hw-scale="dense" data-hw-type="regular">${speeds}</p>`,
      ),
    );
    await open(p, pathToFileURL(page).href);
    const fills = await p.$$eval("div .hw-icon-button", (all) =>
      all.map((button) => {
        const { color, backgroundColor, opacity } = getComputedStyle(button);
        return `${color} ${backgroundColor} ${opacity}`;
      }),
    );
    expect(fills.filter((_, i) => i % 2)).toEqual(fills.filter((_, i) => i % 2 === 0));
    expect(fills.every((fill) => fill.endsWith(" 0.5"))).toBe(true);
    const widths = await p.$$eval("p button", (all) =>
      all.map((button) => button.getBoundingClientRect().width),
    );
    expect(widths[1]).toBe(widths[0]);
    await p.close();
  },
  limit(30_000),
);
