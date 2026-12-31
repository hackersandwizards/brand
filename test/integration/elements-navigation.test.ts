import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { pathToFileURL } from "node:url";
import { measurePage } from "../../scan/element-page";
import { open } from "../../scan/browser";
import { browser, file, only, targetFile } from "./elements-fixtures";

test(
  "a chosen choice, segment and pressed icon button share one fill, day and night",
  async () => {
    const set = `<div class="hw-choices"><label class="hw-choice"><input type="radio" checked>A</label></div><div class="hw-segmented"><button aria-pressed="true">B</button></div><button class="hw-icon-button" aria-pressed="true" data-variant="quiet">C</button>`;
    const body = `<div data-hw-scale="screen">${set}</div><div data-hw-scale="screen" data-theme="dark">${set}</div>`;
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await open(p, pathToFileURL(file("chosen.html", only(body))).href);
    const fills = await p.$$eval("[data-hw-scale]", (scales) =>
      scales.map((s) =>
        [".hw-choice", ".hw-segmented > button", ".hw-icon-button"].map((sel) => {
          const cs = getComputedStyle(
            browserDefined(s.querySelector(sel), `selected control matching ${sel}`),
          );
          return `${cs.backgroundColor} ${cs.color}`;
        }),
      ),
    );
    await p.close();
    for (const theme of fills) expect(new Set(theme).size).toBe(1);
    expect(defined(fills[0], "day selected control fills")[0]).not.toBe(
      defined(fills[1], "night selected control fills")[0],
    );
  },
  limit(30_000),
);

test(
  "a menu entry, tab and accordion row hold the dense item height by mouse, 44 px by touch",
  async () => {
    const body = `<div data-hw-scale="dense"><div class="hw-menu" role="menu"><button class="hw-menu-item" role="menuitem">A</button></div><div class="hw-tabs" role="tablist"><button class="hw-tab" role="tab">B</button></div><div class="hw-accordion"><details><summary>C</summary></details></div></div>`;
    const url = pathToFileURL(file("items.html", only(body))).href;
    const heights = async (touch: boolean) => {
      const p = await browser.newPage();
      await p.emulate({
        viewport: { width: 800, height: 600, isMobile: touch, hasTouch: touch },
        userAgent: "",
      });
      await open(p, url);
      const out = await p.$$eval(".hw-menu-item, .hw-tab, .hw-accordion summary", (els) =>
        els.map((e) => Math.round(e.getBoundingClientRect().height)),
      );
      await p.close();
      return out;
    };
    // The accordion row is its line and padding above the 32 px floor.
    expect(await heights(false)).toEqual([32, 32, 37]);
    expect(await heights(true)).toEqual([44, 44, 44]);
  },
  limit(30_000),
);

test(
  "every item of a navigation list stands 44 px tall by touch, its text in the middle",
  async () => {
    const item = '<li><a href="#">A<span class="hw-nav-count">1</span></a></li>';
    const more = '<li><button type="button">C</button></li>';
    const nav = `<nav class="hw-nav"><ul>${item}<li><details class="hw-disclosure" open><summary>B</summary><ul>${item}</ul></details></li>${more}</ul></nav><nav class="hw-nav" data-variant="lines"><ul>${item}${more}</ul></nav>`;
    const url = pathToFileURL(
      file("nav-touch.html", only(`<div data-hw-scale="dense">${nav}</div>`)),
    ).href;
    const items = async (touch: boolean) => {
      const p = await browser.newPage();
      await p.emulate({
        viewport: { width: 800, height: 600, isMobile: touch, hasTouch: touch },
        userAgent: "",
      });
      await open(p, url);
      const out = await p.$$eval(".hw-nav :is(a, summary, button)", (els) =>
        els.map((e) => {
          const text = document.createRange();
          text.selectNodeContents(e);
          const [box, words] = [e.getBoundingClientRect(), text.getBoundingClientRect()];
          return {
            height: Math.round(box.height),
            centred: Math.abs((box.top + box.bottom - words.top - words.bottom) / 2) <= 1,
          };
        }),
      );
      await p.close();
      return out;
    };
    const rows = (height: number, count: number) =>
      Array<object>(count).fill({ height, centred: true });
    expect(await items(false)).toEqual([...rows(27, 4), ...rows(31, 2)]);
    expect(await items(true)).toEqual(rows(44, 6));
  },
  limit(30_000),
);

test(
  "a line's count stands at the end of its row, beside the sentence, and a line without one stays running text",
  async () => {
    const sentence = "When factories got <mark>electricity</mark>, most did the obvious thing.";
    const line = `<ol><li><button type="button"><span>${sentence}</span> <span class="hw-nav-count">0:19</span></button></li><li><button type="button">${sentence}</button></li></ol>`;
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    const nav = `<div data-hw-scale="dense" style="width: 260px"><nav class="hw-nav" data-variant="lines">${line}</nav></div>`;
    await open(p, pathToFileURL(file("line-count.html", only(nav))).href);
    const row = await p.$eval("button", (button) => {
      const rect = (part: string) =>
        browserDefined(button.querySelector(part), part).getBoundingClientRect();
      const [text, count] = [rect("span"), rect(".hw-nav-count")];
      const box = button.getBoundingClientRect();
      return {
        beside: count.left >= text.right,
        end: Math.round(box.right - count.right),
        middle: Math.round((count.top + count.bottom - box.top - box.bottom) / 2),
      };
    });
    expect(row).toEqual({ beside: true, end: 8, middle: 0 });
    const plain = await p.$eval("li:last-child button", (b) => getComputedStyle(b).display);
    expect(plain).toBe("block");
    await p.close();
  },
  limit(30_000),
);

test(
  "a nav section holding the current page drops its fill; one marked alone keeps it; the ring sits inside",
  async () => {
    const body = `<div data-hw-scale="dense"><nav class="hw-nav" id="held"><ul><li><a href="#" aria-current="true">S</a><ul><li><a href="#" aria-current="page">P</a></li></ul></li></ul></nav><nav class="hw-nav" id="alone"><ul><li><a href="#" aria-current="true">S</a></li></ul></nav></div>`;
    const p = await browser.newPage();
    await open(p, pathToFileURL(file("nav.html", only(body, "hw-focus-ring"))).href);
    const look = (sel: string) =>
      p.$eval(sel, (a) => {
        const cs = getComputedStyle(a);
        return { fill: cs.backgroundColor, color: cs.color, weight: cs.fontWeight };
      });
    const held = await look('#held a[aria-current="true"]');
    const page = await look('#held a[aria-current="page"]');
    const alone = await look('#alone a[aria-current="true"]');
    expect(held.fill).toBe("rgba(0, 0, 0, 0)");
    expect(held.weight).toBe("500");
    expect(held.color).not.toBe(page.color);
    expect(alone).toEqual(page);
    await p.focus('#alone a[aria-current="true"]');
    await p.keyboard.press("Tab");
    await p.keyboard.down("Shift");
    await p.keyboard.press("Tab");
    await p.keyboard.up("Shift");
    expect(await p.$eval(":focus-visible", (a) => getComputedStyle(a).outlineOffset)).toBe("-3px");
    await p.close();
  },
  limit(30_000),
);

test(
  "a popover holding a nav pads 0.75rem all round, a text popover keeps 1rem inline; the check measures both",
  async () => {
    const body = `<div data-hw-scale="dense"><div class="hw-popover" id="text">Gate</div><div class="hw-popover" id="nav"><nav class="hw-nav"><ul><li><a href="#">A</a></li></ul></nav></div></div>`;
    const p = await browser.newPage();
    await open(p, pathToFileURL(file("popover-nav.html", only(body))).href);
    const pad = (sel: string) => p.$eval(sel, (e) => getComputedStyle(e).padding);
    expect(await pad("#text")).toBe("12px 16px");
    expect(await pad("#nav")).toBe("12px");
    await p.close();
    const drifted = await measurePage(
      browser,
      targetFile(
        "popover-nav-drift.html",
        only(`<style>#nav { padding-inline: 1rem }</style>${body}`),
      ),
    );
    expect(drifted.findings.filter((f) => f.element === "popover").map((f) => f.prop)).toEqual([
      "padding-right",
      "padding-left",
    ]);
    const clean = await measurePage(browser, targetFile("popover-nav-clean.html", only(body)));
    expect(clean.findings.filter((f) => f.element === "popover")).toEqual([]);
  },
  limit(60_000),
);

test(
  "a nav group's caption starts on its items' text edge at every scale and under a set --hw-nav-pad",
  async () => {
    const nav = `<nav class="hw-nav"><p class="hw-label hw-nav-group" data-tone="muted">Konten</p><ul><li><a href="#">Firmen</a></li></ul></nav>`;
    const body = ["screen", "dense", "print", "stage"]
      .map((scale) => `<div data-hw-scale="${scale}">${nav}</div>`)
      .concat(`<div data-hw-scale="dense" style="--hw-nav-pad: 0.5625rem 0.5rem">${nav}</div>`)
      .join("");
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await open(p, pathToFileURL(file("nav-caption.html", only(body))).href);
    const edges = await p.$$eval(".hw-nav", (navs) =>
      navs.map((n) =>
        [".hw-nav-group", "a"].map((selector) => {
          const e = browserDefined(n.querySelector(selector), `nav element matching ${selector}`);
          const r = document.createRange();
          r.selectNodeContents(e);
          return (
            Math.round(browserDefined(r.getClientRects()[0], "nav text rectangle").left * 100) / 100
          );
        }),
      ),
    );
    await p.close();
    expect(edges.filter(([caption, link]) => caption !== link)).toEqual([]);
  },
  limit(30_000),
);

test(
  "a nav caption after a list keeps its margin: a page resetting it is red",
  async () => {
    const body = `<div data-hw-scale="dense"><nav class="hw-nav"><p class="hw-label hw-nav-group" data-tone="muted">A</p><ul><li><a href="#">B</a></li></ul><p class="hw-label hw-nav-group" data-tone="muted">C</p><ul><li><a href="#">D</a></li></ul></nav></div>`;
    const reset = await measurePage(
      browser,
      targetFile(
        "nav-caption-reset.html",
        only(`<style>.hw-nav p { margin-block: 0 }</style>${body}`),
      ),
    );
    expect(reset.findings.filter((f) => f.element === "nav").map((f) => f.prop)).toEqual([
      "margin-bottom",
      "margin-top",
    ]);
    const clean = await measurePage(browser, targetFile("nav-caption-clean.html", only(body)));
    expect(clean.findings.filter((f) => f.element === "nav")).toEqual([]);
  },
  limit(60_000),
);
