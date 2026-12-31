import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "puppeteer-core";
import { open } from "../../scan/browser";
import {
  CAPTURE_TIMERS,
  DIALOG,
  type Timers,
  active,
  attr,
  browser,
  css,
  dir,
  fire,
  page,
} from "./behaviour-fixtures";

const fact = (i: number, value = String(i)) =>
  `<div><dt class="hw-label" data-tone="muted">F${i}</dt><dd>${value}</dd></div>`;
const FACT_ROWS = [1, 2, 3, 4, 5].map((i) => fact(i)).join("");

test(
  "a ruled facts list in columns leaves its whole first row open and rules every later row",
  async () => {
    const p = await page(
      `<div style="width:600px"><dl class="hw-facts" data-variant="ruled" data-columns="3">${FACT_ROWS}</dl><dl class="hw-facts" data-variant="ruled">${FACT_ROWS}</dl></div>`,
    );
    const rows = await p.$$eval("dl", (dls) =>
      dls.map((dl) =>
        [...dl.children].map((d) => [
          Math.round(d.getBoundingClientRect().top - dl.getBoundingClientRect().top),
          getComputedStyle(d).borderTopWidth,
        ]),
      ),
    );
    const grid = defined(rows[0], "facts grid");
    const stack = defined(rows[1], "facts stack");
    expect(grid.map(([, b]) => b)).toEqual(["0px", "0px", "0px", "1px", "1px"]);
    expect(new Set(grid.slice(0, 3).map(([t]) => t)).size).toBe(1);
    expect(defined(grid[3], "fourth grid item")[0]).toBe(defined(grid[4], "fifth grid item")[0]);
    expect(stack.map(([, b]) => b)).toEqual(["0px", "1px", "1px", "1px", "1px"]);
    await p.close();
  },
  limit(30_000),
);

test(
  "the rows of unruled facts keep the columns' gap",
  async () => {
    const p = await page(
      `<div style="width:600px"><dl class="hw-facts" data-columns="3">${FACT_ROWS}</dl></div>`,
    );
    expect(await p.$eval("dl", (dl) => getComputedStyle(dl).rowGap)).toBe("16px");
    await p.close();
  },
  limit(30_000),
);

test(
  "a long fact value wraps inside a narrow column",
  async () => {
    const p = await page(
      `<div style="width:240px"><dl class="hw-facts" data-columns="4">${fact(1, "Präsenztraining")}${[2, 3, 4, 5].map((i) => fact(i)).join("")}</dl></div>`,
    );
    expect(
      await p.$eval("dl", (dl) => {
        const [a, b] = [...dl.children].map((d) => d.getBoundingClientRect());
        const text = document.createRange();
        text.selectNodeContents(browserDefined(dl.querySelector("dd"), "first fact value"));
        return (
          text.getBoundingClientRect().right <=
          Math.min(
            browserDefined(a, "first fact label bounds").right,
            browserDefined(b, "first fact value bounds").left,
          )
        );
      }),
    ).toBe(true);
    await p.close();
  },
  limit(30_000),
);

test(
  "the toast region exists before its first toast and leaves a dialog that closes",
  async () => {
    const p = await page(DIALOG);
    expect(await p.$eval(".hw-toasts", (b) => b.childElementCount)).toBe(0);
    await p.click("#o");
    await p.evaluate(() =>
      (window as unknown as { HW: { toast: (m: string, o?: object) => void } }).HW.toast("Fehler", {
        tone: "error",
      }),
    );
    expect(
      await p.$eval(".hw-toasts", (b) => browserDefined(b.parentElement, "toast region parent").id),
    ).toBe("d");
    await p.keyboard.press("Escape");
    await p.waitForFunction(
      () =>
        browserDefined(document.querySelector(".hw-toasts"), "toast region").parentElement ===
        document.body,
    );
    expect(await p.$$eval(".hw-toast", (t) => t.length)).toBe(1);
    await p.close();
  },
  limit(30_000),
);

type BrandWindow = { HW: typeof import("../../elements/behaviour") };

const LIVE = [".hw-toasts", "[data-hw-copy-status]"];
const homes = (p: Awaited<ReturnType<typeof page>>) =>
  p.evaluate(
    (regions) =>
      regions.map(
        (r) =>
          browserDefined(browserDefined(document.querySelector(r), r).parentElement, `${r} home`)
            .id,
      ),
    LIVE,
  );

test(
  "toasts and the copy status move into the element that fills the screen, and back",
  async () => {
    const p = await page(
      `<div id="full"><button id="b">Full</button><button data-hw-copy="x" hidden>Copy</button></div>`,
    );
    await p.evaluate(() => {
      document.body.id = "body";
      (window as unknown as BrandWindow).HW.toast("Before", { tone: "error" });
      const full = browserDefined(document.getElementById("full"), "full");
      document.getElementById("b")?.addEventListener("click", () => void full.requestFullscreen());
    });
    await p.click("#b");
    await p.waitForFunction(() => document.querySelector("#full > .hw-toasts") !== null);
    expect(await homes(p)).toEqual(["full", "full"]);
    await p.evaluate(() =>
      (window as unknown as BrandWindow).HW.toast("Within", { tone: "error" }),
    );
    const drawn = await p.$$eval(".hw-toast", (toasts) =>
      toasts.map((toast) => {
        const { left, top, width, height } = toast.getBoundingClientRect();
        return toast.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      }),
    );
    expect(drawn).toEqual([true, true]);
    await p.evaluate(() => document.exitFullscreen());
    await p.waitForFunction(() => document.querySelector("#body > .hw-toasts") !== null);
    expect(await homes(p)).toEqual(["body", "body"]);
    expect(await p.$$eval(".hw-toast", (toasts) => toasts.length)).toBe(2);
    await p.close();
  },
  limit(30_000),
);

// The element last raised is the one drawn: a modal over a full screen, a full screen from within
// a modal. A page that fills the screen whole keeps its body.
const FULL = `<div id="full"><button id="b">Full</button></div><dialog id="d"><div id="inner"><button id="i">Full</button></div></dialog>`;
/** Fills the screen with `target` on a press of `button`, as a page may only after one. */
async function fillScreen(p: Awaited<ReturnType<typeof page>>, button: string, target: string) {
  await p.$eval(target, (el) => {
    document.addEventListener("click", () => void el.requestFullscreen());
  });
  await p.click(button);
  await p.waitForFunction(() => document.fullscreenElement !== null);
}
const toastHome = (p: Awaited<ReturnType<typeof page>>) =>
  p.evaluate(() => {
    const { HW } = window as unknown as BrandWindow;
    const home = browserDefined(HW.toast("In").parentElement, "toast region").parentElement;
    return browserDefined(home, "the region's parent").localName;
  });

test(
  "a toast stands in a modal opened over a full screen",
  async () => {
    const p = await page(FULL);
    await fillScreen(p, "#b", "#full");
    await p.$eval("#d", (dialog) => (dialog as HTMLDialogElement).showModal());
    expect(await toastHome(p)).toBe("dialog");
    await p.close();
  },
  limit(30_000),
);

test(
  "a toast stands in the part of an open modal that fills the screen",
  async () => {
    const p = await page(FULL);
    await p.$eval("#d", (dialog) => (dialog as HTMLDialogElement).showModal());
    await fillScreen(p, "#i", "#inner");
    expect(await toastHome(p)).toBe("div");
    await p.close();
  },
  limit(30_000),
);

test(
  "a toast stays in the body of a page that fills the screen whole",
  async () => {
    const p = await page(FULL);
    await fillScreen(p, "#b", "html");
    expect(await toastHome(p)).toBe("body");
    await p.close();
  },
  limit(30_000),
);

test(
  "opening a folder keeps the selected document selected",
  async () => {
    const p = await page(
      `<ul class="hw-tree" role="tree"><li role="treeitem" aria-expanded="false" id="f"><span class="hw-tree-row">Ordner</span></li><li role="treeitem" aria-selected="true" id="d"><span class="hw-tree-row">Dokument</span></li></ul>`,
    );
    await p.click("#f .hw-tree-row");
    expect(await attr(p, "#f", "aria-expanded")).toBe("true");
    expect(await attr(p, "#d", "aria-selected")).toBe("true");
    await p.close();
  },
  limit(30_000),
);

test(
  "tabs: one tab stop, arrows move and show the panel, panels stay in step",
  async () => {
    const p = await page(
      `<div role="tablist" class="hw-tabs"><button role="tab" class="hw-tab" id="a" aria-selected="true" aria-controls="pa">A</button><button role="tab" class="hw-tab" id="b" aria-selected="false" aria-controls="pb">B</button></div><div id="pa" role="tabpanel">x</div><div id="pb" role="tabpanel">y</div>`,
    );
    const tabState = () =>
      p.$eval("#b", (tab) => ({
        tabIndex: (tab as HTMLButtonElement).tabIndex,
        selected: tab.getAttribute("aria-selected"),
        active: document.activeElement?.id,
        paHidden: (document.getElementById("pa") as HTMLElement).hidden,
        pbHidden: (document.getElementById("pb") as HTMLElement).hidden,
      }));
    expect(await tabState()).toMatchObject({ tabIndex: -1, pbHidden: true });
    await p.focus("#a");
    await p.keyboard.press("ArrowRight");
    expect(await tabState()).toEqual({
      tabIndex: 0,
      selected: "true",
      active: "b",
      paHidden: true,
      pbHidden: false,
    });
    expect(await active(p)).toBe("B");
    await p.keyboard.press("Home");
    expect(await active(p)).toBe("A");
    await p.close();
  },
  limit(30_000),
);

test(
  "a tree walks by the APG keys: right opens then enters, left closes then climbs",
  async () => {
    const p = await page(
      `<ul class="hw-tree" role="tree"><li role="treeitem" aria-expanded="false" id="f"><span class="hw-tree-row">Ordner</span><ul role="group"><li role="treeitem" id="c"><span class="hw-tree-row">Kind</span></li></ul></li><li role="treeitem" id="z"><span class="hw-tree-row">Zwei</span></li></ul>`,
    );
    await p.focus("#f");
    await p.keyboard.press("ArrowDown");
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("z");
    await p.keyboard.press("ArrowUp");
    await p.keyboard.press("ArrowRight");
    expect(await attr(p, "#f", "aria-expanded")).toBe("true");
    await p.keyboard.press("ArrowRight");
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("c");
    await p.keyboard.press("ArrowLeft");
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("f");
    await p.keyboard.press("ArrowLeft");
    expect(await attr(p, "#f", "aria-expanded")).toBe("false");
    await p.close();
  },
  limit(30_000),
);

test(
  "an expanded last tree item reports a missing focus target on ArrowRight",
  async () => {
    const p = await page(
      '<ul class="hw-tree" role="tree"><li id="last" role="treeitem" aria-expanded="true"><span class="hw-tree-row">Empty folder</span></li></ul>',
    );
    const errors: string[] = [];
    p.on("pageerror", (error) => errors.push(String(error)));
    const result = await p.$eval("#last", (node) => {
      (node as HTMLElement).focus();
      const key = new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      });
      node.dispatchEvent(key);
      return {
        prevented: key.defaultPrevented,
        focused: document.activeElement?.id,
        tabIndex: (node as HTMLElement).tabIndex,
      };
    });
    expect({ ...result, errors }).toEqual({
      errors: ["Error: Uncaught Error: Visible tree item missing: index 1"],
      prevented: true,
      focused: "last",
      tabIndex: 0,
    });
    await p.close();
  },
  limit(30_000),
);

test.each([
  ["Home", "First"],
  ["End", "Last"],
  ["l", "Last"],
] as const)(
  "tree navigation with %s focuses %s",
  async (key, label) => {
    const p = await page(
      '<ul class="hw-tree" role="tree"><li role="treeitem">First</li><li role="treeitem" id="mid">Middle</li><li role="treeitem">Last</li></ul>',
    );
    await p.focus("#mid");
    await p.keyboard.press(key);
    expect(await active(p)).toBe(label);
    await p.close();
  },
  limit(30_000),
);

test.each(["Enter", "Space"] as const)(
  "%s on a linked tree item follows its link",
  async (key) => {
    const p = await page(
      '<ul class="hw-tree" role="tree"><li role="treeitem" id="linked"><span class="hw-tree-row"><a href="#visited">Document</a></span></li></ul>',
    );
    await p.focus("#linked");
    await p.keyboard.press(key);
    expect(await p.evaluate(() => location.hash)).toBe("#visited");
    await p.close();
  },
  limit(30_000),
);

test(
  "a command palette filters, highlights the first hit, moves by arrow and runs on Enter",
  async () => {
    const p = await page(
      `<button data-hw-open="c" id="o">O</button><dialog class="hw-dialog" data-variant="command" id="c" data-hw-shortcut="k"><div class="hw-command-field"><input id="q" role="combobox" aria-controls="l"></div><div class="hw-command-list" id="l" role="listbox"><p class="hw-command-group">G</p><button role="option" class="hw-command-option" onclick="document.title='neu'">Neuer Deal</button><button role="option" class="hw-command-option">Personen</button></div></dialog>`,
    );
    await p.click("#o");
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("q");
    await p.keyboard.type("neu");
    expect(await p.$$eval('[role="option"]:not([hidden])', (o) => o.length)).toBe(1);
    expect(await attr(p, '[role="option"]', "aria-selected")).toBe("true");
    expect(await attr(p, "#q", "aria-activedescendant")).not.toBeNull();
    await p.keyboard.press("Enter");
    expect(await p.title()).toBe("neu");
    await p.close();
  },
  limit(30_000),
);

test(
  "the command shortcut opens the dialog and focuses its combobox",
  async () => {
    const p = await page(
      '<dialog id="command" data-hw-shortcut="k"><input id="query" role="combobox"></dialog>',
    );
    await p.keyboard.down("Control");
    await p.keyboard.press("k");
    await p.keyboard.up("Control");
    expect(
      await p.$eval("#command", (d) => ({
        modal: d.matches(":modal"),
        focus: document.activeElement?.id,
      })),
    ).toEqual({ modal: true, focus: "query" });
    await p.close();
  },
  limit(30_000),
);

test(
  "an error toast uses the live region and displays literal text",
  async () => {
    const p = await page("", "en");
    await p.evaluate(() => {
      (window as unknown as BrandWindow).HW.toast("<b>Failed</b>", { tone: "error" });
    });
    expect(
      await p.$eval(".hw-toasts", (region) => ({
        live: region.getAttribute("aria-live"),
        text: region.querySelector('.hw-toast[data-tone="error"] .hw-toast-text')?.textContent,
        role: region.querySelector('.hw-toast[data-tone="error"]')?.getAttribute("role"),
      })),
    ).toEqual({ live: "polite", text: "<b>Failed</b>", role: "alert" });
    await p.close();
  },
  limit(30_000),
);

test(
  "success toasts dismiss after their duration and error toasts persist",
  async () => {
    const p = await page("", "en");
    await p.evaluate(() => {
      const { HW } = window as unknown as BrandWindow;
      HW.toast("Saved", { tone: "success", duration: 80 });
      HW.toast("<b>Failed</b>", { tone: "error", duration: 80 });
    });
    expect(await attr(p, '.hw-toast[data-tone="success"] .hw-toast-close', "aria-label")).toBe(
      "Close",
    );
    await new Promise((r) => setTimeout(r, 2000));
    expect(await p.$$eval('.hw-toast[data-tone="success"]', (t) => t.length)).toBe(0);
    expect(await p.$$eval('.hw-toast[data-tone="error"]', (t) => t.length)).toBe(1);
    await p.close();
  },
  limit(30_000),
);

test(
  "a toast raised in an already open modal belongs to that dialog immediately",
  async () => {
    const p = await page('<dialog id="d" class="hw-dialog"><p>x</p></dialog>', "en");
    const parent = await p.evaluate(() => {
      (document.querySelector("#d") as HTMLDialogElement).showModal();
      return (window as unknown as BrandWindow).HW.toast("In").parentElement?.parentElement?.id;
    });
    expect(parent).toBe("d");
    await p.close();
  },
  limit(30_000),
);

test(
  "the toast action runs and removes its toast",
  async () => {
    const p = await page("");
    await p.evaluate(() => {
      const { HW } = window as unknown as { HW: typeof import("../../elements/behaviour") };
      HW.toast("Saved", {
        tone: "error",
        action: { label: "Undo", run: () => (document.title = "Undone") },
      });
    });
    await p.click(".hw-toast-action");
    expect(await p.title()).toBe("Undone");
    expect(await p.$$eval(".hw-toast", (toasts) => toasts.length)).toBe(0);
    await p.close();
  },
  limit(30_000),
);

test(
  "a tooltip shows on keyboard focus and closes on Escape",
  async () => {
    const p = await page(
      `<button id="x" aria-describedby="t">A</button><span id="t" role="tooltip" popover="manual" class="hw-tooltip">T</span>`,
    );
    await p.keyboard.press("Tab");
    expect(await p.$eval("#t", (t) => t.matches(":popover-open"))).toBe(true);
    await p.keyboard.press("Escape");
    expect(await p.$eval("#t", (t) => t.matches(":popover-open"))).toBe(false);
    await p.close();
  },
  limit(30_000),
);

test(
  "a carousel's step moves the track, updates the dots and announces, the ends disable",
  async () => {
    const p = await page(
      `<div class="hw-carousel" style="width:300px"><ul class="hw-carousel-track"><li style="flex-basis:100%">1</li><li style="flex-basis:100%">2</li></ul><div class="hw-carousel-controls"><button data-hw-step="-1" id="p">P</button><span data-hw-position></span><button data-hw-step="1" id="n">N</button><p class="hw-sr-only" aria-live="polite"></p></div></div>`,
    );
    expect(await p.$$eval(".hw-carousel-dot", (d) => d.length)).toBe(2);
    expect(await p.$eval("#p", (b) => (b as HTMLButtonElement).disabled)).toBe(true);
    await p.click("#n");
    expect(await p.$eval(".hw-sr-only", (s) => s.textContent)).toBe("2 von 2");
    expect(await p.$eval("#n", (b) => (b as HTMLButtonElement).disabled)).toBe(true);
    await p.close();
  },
  limit(30_000),
);
const position = (p: Page) =>
  p.$$eval(".hw-carousel-dot", (dots) => dots.findIndex((d) => d.hasAttribute("aria-current")));
const AUTOPLAY = `${CAPTURE_TIMERS}<div class="hw-carousel" data-hw-autoplay style="width:300px"><ul class="hw-carousel-track"><li style="flex-basis:100%">1</li><li style="flex-basis:100%">2</li><li style="flex-basis:100%">3</li></ul><div class="hw-carousel-controls"><button data-hw-step="-1">P</button><span data-hw-position></span><button data-hw-step="1">N</button><button data-hw-pause id="pause" aria-pressed="false">II</button><p class="hw-sr-only" aria-live="polite"></p></div></div><p id="away" style="margin-top:400px">away</p>`;

test(
  "a focused toast holds dismissal until focus leaves",
  async () => {
    const p = await page(`${CAPTURE_TIMERS}<button id="after">Continue</button>`, "en", true);
    await p.evaluate(() => (window as unknown as BrandWindow).HW.toast("Saved"));
    await p.focus(".hw-toast-close");
    expect((await fire(p)).delays).toEqual([]);
    expect(await p.$$eval(".hw-toast", (toasts) => toasts.length)).toBe(1);
    await p.focus("#after");
    expect((await fire(p)).delays).toHaveLength(1);
    await p.waitForSelector(".hw-toast", { hidden: true });
    await p.close();
  },
  limit(30_000),
);

test(
  "six carousel items use a position counter instead of dots",
  async () => {
    const p = await page(
      `<div class="hw-carousel" style="width:300px"><ul class="hw-carousel-track">${"<li>Slide</li>".repeat(6)}</ul><div class="hw-carousel-controls"><span data-hw-position></span><button data-hw-step="1">Next</button></div></div>`,
    );
    expect(
      await p.$eval("[data-hw-position]", (position) => ({
        className: position.className,
        text: position.textContent,
      })),
    ).toEqual({ className: "hw-carousel-count", text: "1 / 6" });
    await p.click('[data-hw-step="1"]');
    expect(await p.$eval("[data-hw-position]", (position) => position.textContent)).toBe("2 / 6");
    await p.close();
  },
  limit(30_000),
);

test(
  "carousel autoplay advances, holds under the pointer and resumes when the pointer leaves",
  async () => {
    const p = await page(AUTOPLAY);
    expect(await position(p)).toBe(0);
    expect(await fire(p)).toMatchObject({ delays: [6], position: 1 });
    await p.hover(".hw-carousel-track");
    expect(await fire(p)).toMatchObject({ delays: [], held: true });
    await p.hover("#away");
    expect(await fire(p)).toMatchObject({ position: 2 });
    await p.close();
  },
  limit(30_000),
);

test(
  "the carousel pause button stops autoplay on the current slide",
  async () => {
    const p = await page(AUTOPLAY);
    await fire(p);
    await fire(p);
    await p.click("#pause");
    expect(await attr(p, "#pause", "aria-pressed")).toBe("true");
    await p.hover("#away");
    expect((await fire(p)).delays).toEqual([]);
    expect(await position(p)).toBe(2);
    await p.close();
  },
  limit(30_000),
);

test(
  "a carousel holds four seconds after the reader's step",
  async () => {
    const p = await page(AUTOPLAY);
    await p.$eval(".hw-carousel-track", (t) => t.dispatchEvent(new PointerEvent("pointerdown")));
    expect((await fire(p)).delays).toEqual([4]);
    expect(await position(p)).toBe(0);
    expect((await fire(p)).delays).toEqual([6]);
    expect(await position(p)).toBe(1);
    await p.close();
  },
  limit(30_000),
);

test(
  "reduced motion starts carousel autoplay paused and the reader can resume it",
  async () => {
    const still = await page(AUTOPLAY, "de", true);
    expect(await attr(still, "#pause", "aria-pressed")).toBe("true");
    expect((await fire(still)).delays).toEqual([]);
    await still.click("#pause");
    expect((await fire(still)).delays).toEqual([6]);
    expect(await position(still)).toBe(1);
    await still.close();
  },
  limit(30_000),
);

test(
  "a carousel hides controls when there is nothing to scroll",
  async () => {
    const one = await page(
      `<div class="hw-carousel" style="width:300px"><ul class="hw-carousel-track"><li style="flex-basis:100%">1</li></ul><div class="hw-carousel-controls"><button data-hw-step="-1">P</button><span data-hw-position></span><button data-hw-step="1">N</button></div></div>`,
    );
    expect(await one.$eval(".hw-carousel-controls", (c) => (c as HTMLElement).hidden)).toBe(true);
    await one.close();
  },
  limit(30_000),
);

test(
  "stepping an empty carousel reports an error before announcing or holding",
  async () => {
    const p = await page(
      `${CAPTURE_TIMERS}<div class="hw-carousel" data-hw-autoplay><ul class="hw-carousel-track"></ul><div class="hw-carousel-controls"><button data-hw-step="1">Next</button><p class="hw-sr-only"></p></div></div>`,
    );
    const errors: string[] = [];
    p.on("pageerror", (error) => errors.push(String(error)));
    const result = await p.$eval(".hw-carousel", (carousel) => {
      carousel.querySelector<HTMLButtonElement>('[data-hw-step="1"]')?.click();
      return {
        status: carousel.querySelector(".hw-sr-only")?.textContent,
        timers: (window as unknown as Timers).timers.size,
      };
    });
    expect({ ...result, errors }).toEqual({
      errors: ["Error: Uncaught Error: Carousel slide missing: index NaN"],
      status: "",
      timers: 0,
    });
    await p.close();
  },
  limit(30_000),
);

test(
  "a carousel takes controls named by id, keeps dots the page wrote, and wires alone",
  async () => {
    const items = `<ul class="hw-carousel-track"><li style="flex-basis:100%">1</li><li style="flex-basis:100%">2</li></ul>`;
    const dot = (n: number) =>
      `<button type="button" class="hw-carousel-dot" aria-label="Stimme ${n}"><span></span></button>`;
    const controls = `<div class="hw-carousel-controls" id="c"><button data-hw-step="-1">P</button><span data-hw-position>${dot(1)}${dot(2)}</span><button data-hw-step="1" id="n">N</button></div>`;
    const body = `<div class="hw-carousel" data-hw-controls="c" style="width:300px">${items}</div><p>Text</p>${controls}`;
    const p = await page(body);
    expect(
      await p.$$eval(".hw-carousel-dot", (d) => d.map((x) => x.getAttribute("aria-label"))),
    ).toEqual(["Stimme 1", "Stimme 2"]);
    await p.click("#n");
    await p.waitForFunction(
      () =>
        browserDefined(document.querySelector(".hw-carousel-track"), "carousel track").scrollLeft >
        0,
    );
    expect(
      await p.$$eval(".hw-carousel-dot", (d) => d.map((x) => x.getAttribute("aria-current"))),
    ).toEqual([null, "true"]);
    await p.close();
    // carousels() alone wires the carousel and installs no document-wide handler, such as the toast
    // region.
    const alone = await browser.newPage();
    await alone.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    const f = join(dir, "carousels-alone.html");
    writeFileSync(
      f,
      `<!doctype html><html lang="de"><head>${css}</head><body>${body}<script src="carousel.js"></script><script>HWCarousel.carousels();</script></body></html>`,
    );
    await open(alone, pathToFileURL(f).href);
    await alone.click("#n");
    await alone.waitForFunction(
      () =>
        browserDefined(document.querySelector(".hw-carousel-track"), "carousel track").scrollLeft >
        0,
    );
    expect(await alone.$$eval("[aria-live]", (r) => r.length)).toBe(0);
    await alone.close();
  },
  limit(30_000),
);

test(
  "controls outside an autoplaying carousel show its state and hold it while used",
  async () => {
    const items = `<ul class="hw-carousel-track"><li style="flex-basis:100%">1</li><li style="flex-basis:100%">2</li></ul>`;
    const controls = `<div class="hw-carousel-controls" id="c"><button data-hw-step="-1">P</button><span data-hw-position></span><button data-hw-step="1" id="n">N</button></div>`;
    const p = await page(
      `<div id="k" class="hw-carousel" data-hw-autoplay data-hw-controls="c" style="width:300px">${items}</div><p>Text</p>`,
    );
    await p.evaluate((html) => {
      document.body.insertAdjacentHTML("beforeend", html);
      (window as unknown as { HW: { enhance: () => void } }).HW.enhance();
    }, controls);
    expect(await p.$eval("#c", (c) => c.hasAttribute("data-hw-autoplay"))).toBe(true);
    await p.focus("#n");
    expect(await p.$eval("#k", (c) => c.hasAttribute("data-hw-held"))).toBe(true);
    expect(await p.$eval("#c", (c) => c.hasAttribute("data-hw-held"))).toBe(true);
    await p.close();
  },
  limit(30_000),
);
