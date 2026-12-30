import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "puppeteer-core";
import sharp from "sharp";
import { open } from "../../scan/browser";
import { ROOT } from "../../scripts/git";
import { createBrowserColorProbe } from "./color-probe";
import { CAPTURE_TIMERS, attr, browser, css, dir, fire, page } from "./behaviour-fixtures";

test(
  "a segment takes the control's letter case and tracking, a button's included",
  async () => {
    const p = await page(
      `<div class="hw-segmented" style="text-transform: uppercase; letter-spacing: 2px"><a href="#">Ansicht</a><button>Liste</button></div>`,
    );
    const style = await p.$$eval(".hw-segmented > *", (els) =>
      els.map((e) => [getComputedStyle(e).textTransform, getComputedStyle(e).letterSpacing]),
    );
    expect(style).toEqual([
      ["uppercase", "2px"],
      ["uppercase", "2px"],
    ]);
    await p.close();
  },
  limit(30_000),
);

// A catalogue's static sample shows an element's hover with data-hw-hover, as data-hw-focus does
// its focus: every hover rule of the elements takes the attribute too.
test(
  "every hover rule of the elements also answers data-hw-hover",
  async () => {
    const bare: string[] = [];
    for (const f of new Bun.Glob("elements/*.css").scanSync(ROOT))
      for (const m of readFileSync(join(ROOT, f), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .matchAll(/:hover(?![\w-]|,\s*\[data-hw-hover\])/g))
        bare.push(`${f}@${m.index}`);
    expect(bare).toEqual([]);
    const p = await page(
      `<button class="hw-button" id="n">A</button><button class="hw-button" id="h" data-hw-hover>B</button>`,
    );
    const fill = (s: string) => p.$eval(s, (e) => getComputedStyle(e).backgroundColor);
    expect(await fill("#h")).not.toBe(await fill("#n"));
    await p.close();
  },
  limit(30_000),
);

test(
  "the character count reads the limit, then the overrun as an error, and back",
  async () => {
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    const f = join(dir, "count.html");
    writeFileSync(
      f,
      `<!doctype html><html lang="de"><head>${css}</head><body data-hw-scale="screen"><textarea class="hw-field" id="n" aria-describedby="n-count">abc</textarea><p class="hw-form-count" id="n-count" data-for="n" data-max="5" data-left="Noch {n} Zeichen" data-over="{n} Zeichen zu viel">Höchstens 5 Zeichen</p><script src="form.js"></script></body></html>`,
    );
    await open(p, pathToFileURL(f).href);
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    const before = await p.$eval("#n-count", (c) => getComputedStyle(c).color);
    await p.evaluate(() =>
      (window as unknown as { HWForm: { enhanceForms(): void } }).HWForm.enhanceForms(),
    );
    const read = () =>
      p.$eval("#n-count", (count) => [
        count.textContent,
        count.getAttribute("data-state"),
        browserDefined(document.getElementById("n"), "counted textarea #n").getAttribute(
          "aria-invalid",
        ),
        getComputedStyle(count).color,
      ]);
    const [left, , , quiet] = await read();
    expect([left, quiet]).toEqual(["Noch 2 Zeichen", before]);
    await p.type("#n", "defg");
    const [overText, state, invalid, red] = await read();
    expect([overText, state, invalid]).toEqual(["2 Zeichen zu viel", "over", "true"]);
    expect(red).not.toBe(quiet);
    await p.keyboard.press("Backspace");
    await p.keyboard.press("Backspace");
    expect((await read()).slice(0, 3)).toEqual(["Noch 0 Zeichen", null, null]);
    expect(errors).toEqual([]);
    await p.close();
  },
  limit(30_000),
);

const formPage = async (body: string) => {
  const p = await page(body);
  await p.addScriptTag({ path: join(dir, "form.js") });
  await p.evaluate(() => {
    const { HWForm } = window as unknown as { HWForm: typeof import("../../elements/form") };
    HWForm.enhanceForms();
    HWForm.enhanceForms();
  });
  return p;
};

test(
  "a range in parts takes its fill on the wrapper, and each part shows its own share of it",
  async () => {
    const p = await formPage(
      `<div class="hw-range-parts">${[0, 40, 80]
        .map(
          (from) =>
            `<span class="hw-range-part" style="--hw-range-from: ${from}; --hw-range-to: ${Math.min(from + 40, 100)}"></span>`,
        )
        .join("")}<input type="range" class="hw-range" min="0" max="50" value="30"></div>`,
    );
    const read = () =>
      p.$eval(".hw-range-parts", (parts) => [
        getComputedStyle(parts).getPropertyValue("--hw-range-fill"),
        browserDefined(parts.querySelector("input"), "range").getAttribute("style"),
        ...[...parts.querySelectorAll(".hw-range-part")].map((part) =>
          Math.round(
            (100 * parseFloat(getComputedStyle(part, "::before").width)) /
              part.getBoundingClientRect().width,
          ),
        ),
      ]);
    expect(await read()).toEqual(["60%", null, 100, 50, 0]);
    const gaps = await p.$$eval(".hw-range-part", (parts) => {
      const boxes = parts.map((part) => part.getBoundingClientRect());
      const rights = boxes.map((box) => box.right);
      return boxes.slice(1).map((box) => Math.round(box.left - Number(rights.shift())));
    });
    expect(gaps).toEqual([4, 4]);
    await p.focus("input");
    await p.keyboard.press("End");
    expect(await read()).toEqual(["100%", null, 100, 100, 100]);
    await p.close();
  },
  limit(30_000),
);

test(
  "the count announces edits only after a pause and preserves authored invalid state",
  async () => {
    const p = await formPage(
      `${CAPTURE_TIMERS}<textarea id="note" aria-invalid="true">a</textarea><p class="hw-form-count" data-for="note" data-max="1" data-left="{n} left" data-over="{n} over"></p>`,
    );
    expect(await attr(p, ".hw-form-count", "aria-live")).toBe("off");
    expect((await fire(p)).delays).toEqual([]);
    await p.type("#note", "b");
    expect(await attr(p, ".hw-form-count", "aria-live")).toBe("off");
    expect((await fire(p)).delays).toEqual([1]);
    await p.keyboard.press("Backspace");
    await fire(p);
    expect(
      await p.$eval(".hw-form-count", (count) => ({
        live: count.getAttribute("aria-live"),
        label: count.textContent,
        invalid: document.getElementById("note")?.getAttribute("aria-invalid"),
      })),
    ).toEqual({ live: "polite", label: "0 left", invalid: "true" });
    await p.close();
  },
  limit(30_000),
);

test(
  "the password toggle reveals and conceals its field once per click",
  async () => {
    const p = await formPage(
      '<input id="secret" type="password"><button class="hw-field-toggle" aria-controls="secret" aria-pressed="false" hidden>Show</button>',
    );
    const state = () =>
      p.$eval(".hw-field-toggle", (button) => ({
        hidden: (button as HTMLButtonElement).hidden,
        pressed: button.getAttribute("aria-pressed"),
        type: (document.getElementById("secret") as HTMLInputElement).type,
      }));
    await p.click(".hw-field-toggle");
    expect(await state()).toEqual({ hidden: false, pressed: "true", type: "text" });
    await p.click(".hw-field-toggle");
    expect(await state()).toEqual({ hidden: false, pressed: "false", type: "password" });
    await p.close();
  },
  limit(30_000),
);

test(
  "a range thumb's fill follows input and form reset",
  async () => {
    const p = await formPage(
      '<form><input class="hw-range" type="range" min="10" max="30" value="15"><button type="reset">Reset</button></form>',
    );
    const fill = () =>
      p.$eval(".hw-range", (range) =>
        (range as HTMLInputElement).style.getPropertyValue("--hw-range-fill"),
      );
    expect(await fill()).toBe("25%");
    await p.focus(".hw-range");
    await p.keyboard.press("End");
    expect(await fill()).toBe("100%");
    await p.click('[type="reset"]');
    await p.waitForFunction(
      () =>
        document
          .querySelector<HTMLInputElement>(".hw-range")
          ?.style.getPropertyValue("--hw-range-fill") === "25%",
    );
    await p.close();
  },
  limit(30_000),
);

test(
  "a scrolling table's wrapper is a tab stop while its table scrolls, none while it fits",
  async () => {
    const row = (n: number) => `<tr>${"<td>Spalte mit Inhalt</td>".repeat(n)}</tr>`;
    const wrap = (id: string, n: number) =>
      `<div id="${id}" class="hw-table-scroll" tabindex="0" role="region" aria-label="${id}" style="width: 20rem"><table class="hw-table">${row(n)}</table></div>`;
    const p = await page(wrap("wide", 8) + wrap("narrow", 1));
    await p.waitForFunction(
      () =>
        !browserDefined(document.getElementById("narrow"), "table wrapper #narrow").hasAttribute(
          "tabindex",
        ),
    );
    expect(await attr(p, "#wide", "tabindex")).toBe("0");
    await p.$eval("#narrow tr", (tr) =>
      tr.insertAdjacentHTML("beforeend", "<td>x</td>".repeat(30)),
    );
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("narrow"), "table wrapper #narrow").getAttribute(
          "tabindex",
        ) === "0",
    );
    await p.close();
  },
  limit(30_000),
);

/** Whether the focus ring of the control at `sel` shows whole: a purple column at its left and at
 * its right, nearly its height. */
const ringWhole = async (p: Page, sel: string) => {
  const a = defined(await p.$(sel), `control ${sel}`);
  await a.evaluate((e) => e.setAttribute("data-hw-focus", ""));
  const r = defined(await a.boundingBox(), `bounds of ${sel}`);
  const clip = { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 };
  // Within the viewport: capturing beyond it lays the page out again and moves the scroll.
  const { data, info } = await sharp(await p.screenshot({ clip, captureBeyondViewport: false }))
    .raw()
    .toBuffer({ resolveWithObject: true });
  await a.evaluate((e) => e.removeAttribute("data-hw-focus"));
  const columns = Array.from({ length: info.width }, (_, x) => {
    let n = 0;
    for (let y = 0; y < info.height; y++) {
      const i = (y * info.width + x) * info.channels;
      if (
        defined(data[i + 2], "blue screenshot channel") > 180 &&
        defined(data[i + 1], "green screenshot channel") < 110 &&
        defined(data[i], "red screenshot channel") > 100
      )
        n++;
    }
    return n;
  });
  return [columns.slice(0, 12), columns.slice(-12)].every((c) => Math.max(...c) >= r.height * 0.8);
};

test(
  "a scrolling table starts where the text does, its ring room past it; a fitting one sits where a bare one does; a control at either side keeps its whole ring",
  async () => {
    const wide = (id: string) =>
      `<div id="${id}" class="hw-table-scroll" tabindex="0"><table class="hw-table"><tr><td><a class="hw-link" href="#a">Erste</a></td>${"<td>Spalte mit Inhalt</td>".repeat(16)}<td><a class="hw-link" href="#b">Letzte</a></td></tr></table></div>`;
    const fits = `<div id="fits" class="hw-table-scroll" tabindex="0"><table class="hw-table"><tr><td><a class="hw-link" href="#a">Erste</a></td><td><a class="hw-link" href="#b">Letzte</a></td></tr></table></div>`;
    const p = await page(
      `<div class="hw-focus-ring" style="width: 30rem"><div>${wide("plain")}</div><blockquote class="hw-quote">${wide("quote")}</blockquote><div class="hw-card">${wide("card")}</div><div>${fits}</div></div>`,
    );
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("fits"), "table wrapper #fits").dataset.hwScrolls ===
        "false",
    );
    // Per wrapper: its mark, the container's own overflow, how far the wrapper reaches past the
    // container's box, and how far the table starts from the container's content edge. A scrolling
    // table reaches past a container without side padding by the ring's room, inside a card's.
    expect(
      await p.$$eval(".hw-table-scroll", (ws) =>
        ws.map((w) => {
          const c = browserDefined(w.parentElement, "table wrapper container");
          const [a, b] = [c.getBoundingClientRect(), w.getBoundingClientRect()];
          const start =
            a.left +
            parseFloat(getComputedStyle(c).borderLeftWidth) +
            parseFloat(getComputedStyle(c).paddingLeft);
          return [
            (w as HTMLElement).dataset.hwScrolls,
            c.scrollWidth - c.clientWidth,
            Math.max(0, a.left - b.left, b.right - a.right),
            browserDefined(w.querySelector("table"), "wrapped table").getBoundingClientRect().left -
              start,
          ];
        }),
      ),
    ).toEqual([
      ["true", 5, 5, 0],
      ["true", 5, 5, 0],
      ["true", 0, 0, 0],
      ["false", 0, 0, 0],
    ]);
    for (const [wrapper, link, end] of [
      ["#plain", "td:first-child a", 0],
      ["#plain", "td:last-child a", 1],
      ["#fits", "td:first-child a", 0],
      ["#fits", "td:last-child a", 0],
    ] as const) {
      await p.$eval(
        wrapper,
        async (w, end) => {
          w.scrollLeft = end * w.scrollWidth;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        },
        end,
      );
      const whole = await ringWhole(p, `${wrapper} ${link}`);
      expect({ wrapper, link, whole }).toEqual({ wrapper, link, whole: true });
    }
    // On paper a scrolling table keeps no room: it starts where a bare one does.
    await p.emulateMediaType("print");
    expect(
      await p.$eval("#plain", (w) => [
        getComputedStyle(w).paddingLeft,
        getComputedStyle(w).marginLeft,
      ]),
    ).toEqual(["0px", "0px"]);
    await p.close();
  },
  limit(30_000),
);

// The room a scrolling table takes widens the wrapper's box, never its content box, which the mark
// measures: a table a few pixels wider than its column stays marked.
test(
  "a table a few pixels wider than its column stays marked as scrolling",
  async () => {
    const p = await page(
      `<div style="width: 400px"><div id="near" class="hw-table-scroll" tabindex="0"><table class="hw-table" style="width: 405px"><tr><td>Zelle</td></tr></table></div></div>`,
    );
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("near"), "table wrapper #near").dataset.hwScrolls ===
        "true",
    );
    // The table grows by a pixel after the mark, as it does when a font loads.
    await p.$eval("#near table", async (t) => {
      (t as HTMLElement).style.width = "406px";
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200))),
      );
    });
    expect(await p.$eval("#near", (w) => (w as HTMLElement).dataset.hwScrolls)).toBe("true");
    await p.close();
  },
  limit(30_000),
);

test(
  "under CSS zoom a table that fits its column is not marked as scrolling",
  async () => {
    // A table filling its column exactly: the padding counted unzoomed would leave it short.
    const p = await page(
      `<div style="zoom: 0.5; width: 400px"><div id="z" class="hw-table-scroll" tabindex="0" data-hw-scrolls="true" style="width: 400px"><table class="hw-table" style="width: 100%"><tr><td>Zelle</td></tr></table></div></div>`,
    );
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("z"), "table wrapper #z").dataset.hwScrolls ===
        "false",
      {
        timeout: 3000,
      },
    );
    expect(await p.$eval("#z", (w) => w.scrollWidth > w.clientWidth)).toBe(false);
    await p.close();
  },
  limit(30_000),
);

// A grid or flex item cannot shrink below a visible overflow's content: a table that fit once would
// hold its column wide and the page would scroll sideways.
test(
  "a table that fits in a grid starts to scroll when the grid narrows",
  async () => {
    const p = await page(
      `<div id="grid" style="display: grid; width: 1200px"><div id="t" class="hw-table-scroll" tabindex="0"><table class="hw-table" style="width: 600px"><tr><td>Zelle</td></tr></table></div></div>`,
    );
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("t"), "table wrapper #t").dataset.hwScrolls ===
        "false",
    );
    await p.$eval("#grid", (g) => ((g as HTMLElement).style.width = "300px"));
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("t"), "table wrapper #t").dataset.hwScrolls ===
        "true",
      {
        timeout: 3000,
      },
    );
    expect(await p.$eval("#t", (w) => w.getBoundingClientRect().width)).toBeLessThanOrEqual(310);
    await p.close();
  },
  limit(30_000),
);

test(
  "a scrolling table shows a shadow at each side with more to see, a table that fits none",
  async () => {
    const wrap = (id: string, n: number) =>
      `<div id="${id}" class="hw-table-scroll" tabindex="0" style="width: 20rem"><table class="hw-table"><tr>${"<td>Spalte mit Inhalt</td>".repeat(n)}</tr></table></div>`;
    const p = await page(wrap("wide", 16) + wrap("fits", 1));
    const sides = (id: string, to: number) =>
      p.$eval(
        `#${id}`,
        async (w, to) => {
          w.scrollLeft = to;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const s = getComputedStyle(w);
          return [s.getPropertyValue("--_hw-table-start"), s.getPropertyValue("--_hw-table-end")];
        },
        to,
      );
    expect(await sides("wide", 0)).toEqual(["0", "1"]);
    expect(await sides("wide", 100)).toEqual(["1", "1"]);
    expect(await sides("wide", await p.$eval("#wide", (w) => w.scrollWidth))).toEqual(["1", "0"]);
    expect(await sides("fits", 0)).toEqual(["0", "0"]);
    // Both shadows are drawn: an invalid colour would leave the background none.
    expect(
      await p.$eval(
        "#wide",
        (w) => getComputedStyle(w).backgroundImage.match(/radial-gradient/g)?.length,
      ),
    ).toBe(2);
    await p.close();
  },
  limit(30_000),
);

// axe reads no contrast over a gradient, so the catalog's contrast check takes the shadow off; this
// measures what it leaves out: each table text colour over its ground with the shadow at full.
test(
  "every table text colour keeps AA contrast over the edge shadow at full strength",
  async () => {
    const table = `<div class="hw-table-scroll" data-hw-scrolls="true"><table class="hw-table"><thead><tr><th>Kopf</th></tr></thead><tbody><tr><td>Zelle <a class="hw-link" href="#a">Link</a></td></tr></tbody></table></div>`;
    const grounds = (theme: string, background: string, ink: string) =>
      `<div data-theme="${theme}" style="background: var(${background}); color: var(${ink}); padding: 1rem"><div>${table}</div><blockquote class="hw-quote">${table}</blockquote><div class="hw-card" data-variant="tint">${table}</div></div>`;
    const p = await page(
      grounds("light", "--color-white", "--color-ink") +
        grounds("dark", "--color-night", "--color-night-ink"),
    );
    const colors = await p.evaluateHandle(createBrowserColorProbe);
    const lowest = (cue: string) =>
      p.evaluate(
        (cue, { rgba, luminance }) => {
          return Math.min(
            ...[...document.querySelectorAll<HTMLElement>(".hw-table-scroll")].flatMap((w) => {
              w.style.setProperty("--_hw-table-cue", cue);
              const section = browserDefined(w.closest("[data-theme]"), "table theme section");
              const layers: (readonly [number, number, number, number])[] = [];
              for (
                let ground = browserDefined(w.parentElement, "table wrapper container");
                ground !== section;
                ground = browserDefined(ground.parentElement, "table background ancestor")
              )
                layers.push(rgba(ground, getComputedStyle(ground).backgroundColor));
              layers.push(rgba(section, getComputedStyle(section).backgroundColor));
              const over = (base: number[], top: readonly [number, number, number, number]) =>
                base
                  .slice(0, 3)
                  .map(
                    (v, i) =>
                      v * (1 - top[3]) + browserDefined(top[i], "overlay RGB channel") * top[3],
                  );
              const ground = layers.reduceRight((base, top) => over(base, top), [1, 1, 1]);
              const under = over(ground, rgba(w, "var(--_hw-table-cue)"));
              return [...w.querySelectorAll("th, td, a")].map((t) => {
                const [a, b] = [
                  luminance(t, rgba(t, getComputedStyle(t).color)),
                  luminance(w, under),
                ];
                return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
              });
            }),
          );
        },
        cue,
        colors,
      );
    expect(await lowest("")).toBeGreaterThanOrEqual(4.5);
    // The control: a shadow of full ink must fail.
    expect(await lowest("var(--color-ink)")).toBeLessThan(4.5);
    await p.close();
  },
  limit(30_000),
);

test(
  "the held first column covers the room beside it, keeps a focused link's ring whole, and --hw-table-held: none turns it off",
  async () => {
    const wide = (id: string, style = "") =>
      `<div id="${id}" class="hw-table-scroll" tabindex="0" style="${style}"><table class="hw-table">${`<tr><td><a class="hw-link" href="#a">Zeile</a></td>${"<td>Spalte mit Inhalt</td>".repeat(17)}</tr>`.repeat(2)}</table></div>`;
    const p = await page(
      '<div class="hw-focus-ring">' +
        wide("held") +
        wide("off", "--hw-table-held: none") +
        wide("table").replace(
          '<table class="hw-table">',
          '<table class="hw-table" style="--hw-table-held: none">',
        ) +
        `<div data-hw-scale="print">${wide("print")}</div>` +
        "</div>",
    );
    await p.setViewport({ width: 700, height: 600 });
    await p.waitForFunction(
      () =>
        browserDefined(document.getElementById("held"), "table wrapper #held").dataset.hwScrolls ===
        "true",
    );
    // Scrolled, the held cell stands in the wrapper's room for a ring and covers the room at its left:
    // the strip beside it hits the held cell, not a scrolled one.
    const read = (id: string) =>
      p.$eval(`#${id}`, async (w) => {
        w.scrollLeft = 120;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const td = browserDefined(w.querySelector("td"), "held table cell");
        const s = getComputedStyle(td);
        const [a, b] = [w.getBoundingClientRect(), td.getBoundingClientRect()];
        return {
          gap: b.left - a.left,
          strip: document.elementFromPoint(a.left + 2, (b.top + b.bottom) / 2) === td,
          position: s.position,
          maxWidth: s.maxWidth,
          animation: s.animationName,
          padding: getComputedStyle(w).scrollPaddingInlineStart,
        };
      });
    expect(await read("held")).toEqual({
      gap: 5,
      strip: true,
      position: "sticky",
      maxWidth: "280px",
      animation: "hw-table-held",
      padding: "290px",
    });
    expect(await ringWhole(p, "#held td:first-child a")).toBe(true);
    expect(await read("off")).toMatchObject({
      position: "static",
      maxWidth: "none",
      animation: "none",
      padding: "auto",
    });
    // Set on the table, it reaches the cells; the wrapper keeps its scroll padding.
    expect(await read("table")).toMatchObject({
      position: "static",
      maxWidth: "none",
      animation: "none",
      padding: "290px",
    });
    // A print-scale page on a narrow screen holds no column either.
    expect(await read("print")).toMatchObject({
      position: "static",
      maxWidth: "none",
      animation: "none",
    });
    await p.close();
  },
  limit(30_000),
);
