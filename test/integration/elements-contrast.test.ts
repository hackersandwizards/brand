import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { pathToFileURL } from "node:url";
import { measurePage } from "../../scan/element-page";
import { createBrowserColorProbe } from "./color-probe";
import { browser, file, only, page, targetFile } from "./elements-fixtures";

// Every label, toned or hued, on every 7 % wash, on each ground of its theme, at a phone's 412 px:
// 4.5:1 or more. The plain hue on a status wash is drift.
test(
  "every label clears 4.5:1 on every wash, light and night, at 412 px",
  async () => {
    const labels = ["", 'data-tone="muted"', 'data-tone="ink"']
      .concat(["purple", "amber", "green", "red"].map((h) => `data-hue="${h}"`))
      .map((a) => `<span class="hw-label" ${a}>Label</span>`)
      .join(" ");
    const washes = ["warning", "error", "success", "info"]
      .map((t) => `<div class="hw-status" data-tone="${t}">${labels}</div>`)
      .concat(
        `<div class="hw-callout">${labels}</div>`,
        `<div class="hw-callout" data-hue="purple">${labels}</div>`,
        `<div class="hw-card" data-variant="tint">${labels}</div>`,
      )
      .join("");
    const grounds = [
      ["light", "--color-bg"],
      ["light", "--color-white"],
      ["dark", "--color-night"],
      ["dark", "--color-night-2"],
    ]
      .map(
        ([t, g]) =>
          `<div data-theme="${t}" style="background: var(${g}); padding: 1px">${washes}</div>`,
      )
      .join("");
    const tab = await browser.newPage();
    await tab.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await tab.setViewport({ width: 412, height: 900 });
    await tab.goto(pathToFileURL(file("wash.html", only(grounds))).href);
    const colors = await tab.evaluateHandle(createBrowserColorProbe);
    const low = await tab.evaluate(({ rgba, luminance }) => {
      return [...document.querySelectorAll<HTMLElement>(".hw-label")]
        .map((el) => {
          const box = browserDefined(el.parentElement, "control parent");
          const ground = rgba(
            document.body,
            getComputedStyle(browserDefined(box.parentElement, "status label background"))
              .backgroundColor,
          );
          const wash = rgba(document.body, getComputedStyle(box).backgroundColor);
          const under = ground
            .slice(0, 3)
            .map(
              (g, i) =>
                browserDefined(wash[i], "label wash RGB channel") * wash[3] + g * (1 - wash[3]),
            );
          const [x, y] = [
            luminance(document.body, rgba(document.body, getComputedStyle(el).color)),
            luminance(document.body, under),
          ].sort((p, q) => q - p);
          const ratio =
            (browserDefined(x, "higher luminance") + 0.05) /
            (browserDefined(y, "lower luminance") + 0.05);
          const name = `${browserDefined(box.closest("[data-theme]"), "label theme section").getAttribute("style")} ${box.outerHTML.split(">")[0]} ${el.outerHTML}`;
          return { name, ratio };
        })
        .filter(({ ratio }) => !(ratio >= 4.5));
    }, colors);
    await tab.close();
    expect(low).toEqual([]);
    const plain = await measurePage(
      browser,
      targetFile(
        "wash-drift.html",
        page('.hw-status .hw-label[data-hue="red"] { color: var(--color-red) }'),
      ),
    );
    const labelFindings = plain.findings.filter((f) => f.element === "label");
    expect(labelFindings.map((f) => f.prop)).toContain("color");
  },
  limit(60_000),
);

// Every text of every sample, in every scale and theme, against the background colours behind it:
// 4.5:1, 3:1 at large size (24 px, or 18.66 px bold). A control's own fill counts, the browser's
// included. A disabled control is exempt. The control page gives the sort buttons back the
// browser's fill, border and padding, and must fail both checks.
test(
  "every text in every sample clears WCAG AA in every scale, day and night",
  async () => {
    const grounds =
      '[data-theme="light"] { background: var(--color-white); color: var(--color-ink) } [data-theme="dark"] { background: var(--color-night); color: var(--color-night-ink) }';
    const measure = async (name: string, css: string) => {
      const tab = await browser.newPage();
      await tab.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
      await tab.goto(pathToFileURL(file(name, page(css))).href);
      const colors = await tab.evaluateHandle(createBrowserColorProbe);
      const low = await tab.evaluate(({ rgba, luminance }) => {
        const over = (top: readonly [number, number, number, number], under: number[]) =>
          under.map(
            (u, i) => browserDefined(top[i], "overlay RGB channel") * top[3] + u * (1 - top[3]),
          );
        // The fills from the theme section down to el, composited in order.
        const behind = (el: Element) => {
          const chain: Element[] = [];
          const theme = browserDefined(el.closest("[data-theme]"), "text theme section");
          for (
            let current = el;
            current !== theme;
            current = browserDefined(current.parentElement, "theme ancestor")
          ) {
            chain.unshift(current);
          }
          chain.unshift(theme);
          return chain.reduce(
            (c, e) => over(rgba(document.body, getComputedStyle(e).backgroundColor), c),
            [1, 1, 1],
          );
        };
        const tiles = document.querySelectorAll(
          "[data-hw-scale] > :is([data-hw-tile], [data-hw-sample])",
        );
        const measurements = [...tiles].flatMap((tile) => {
          const text = [tile, ...tile.querySelectorAll("*")]
            .filter((el) => !el.closest(":disabled, [aria-hidden]"))
            .filter((el) =>
              [...el.childNodes]
                .filter((node) => node.nodeType === Node.TEXT_NODE)
                .some((node) =>
                  Boolean(browserDefined(node.textContent, "text node content").trim()),
                ),
            )
            .map((el) => ({ el, style: getComputedStyle(el) }))
            .filter(({ style }) => style.visibility !== "hidden")
            .filter(({ style }) => style.display !== "none");
          return text.map(({ el, style: s }) => {
            const under = behind(el);
            const [x, y] = [
              luminance(document.body, over(rgba(document.body, s.color), under)),
              luminance(document.body, under),
            ].sort((p, q) => q - p);
            const ratio =
              (browserDefined(x, "higher luminance") + 0.05) /
              (browserDefined(y, "lower luminance") + 0.05);
            const px = parseFloat(s.fontSize);
            const weight = Number(s.fontWeight);
            const section = browserDefined(tile.parentElement, "tile scale section");
            const name = [
              tile.getAttribute("data-hw-tile"),
              tile.getAttribute("data-hw-sample"),
            ].join("");
            return {
              element: `${section.dataset.hwScale} ${section.dataset.theme} ${name} ${el.tagName.toLowerCase()} "${browserDefined(el.textContent, "element text content").trim().slice(0, 20)}"`,
              ratio,
              px,
              weight,
            };
          });
        });
        const large = new Set([
          ...measurements.filter(({ px }) => px >= 24),
          ...measurements.filter(({ px }) => px >= 18.66).filter(({ weight }) => weight >= 700),
        ]);
        const regular = measurements.filter((reading) => !large.has(reading));
        return [
          ...regular.filter(({ ratio }) => !(ratio >= 4.5)),
          ...[...large].filter(({ ratio }) => !(ratio >= 3)),
        ];
      }, colors);
      // A button or select in a label or a table head takes the role it sits in: its colour, no face.
      const faced = await tab.evaluate(() =>
        [
          ...document.querySelectorAll(
            "[data-hw-scale] :is(.hw-label, .hw-table th) :is(button, select):not([class])",
          ),
        ]
          .map((el) => {
            const style = getComputedStyle(el);
            const { hwScale, theme } = browserDefined(
              el.closest<HTMLElement>("[data-hw-scale]"),
              "control scale section",
            ).dataset;
            return {
              element: `${hwScale} ${theme} ${browserDefined(el.textContent, "element text content").trim()}`,
              paint: [style.color, style.backgroundColor, style.borderWidth, style.padding].join(
                "/",
              ),
              expected: [
                getComputedStyle(browserDefined(el.parentElement, "control parent")).color,
                "rgba(0, 0, 0, 0)",
                "0px",
                "0px",
              ].join("/"),
            };
          })
          .filter(({ paint, expected }) => paint !== expected),
      );
      await tab.close();
      return { low, faced };
    };
    expect(await measure("contrast.html", grounds)).toEqual({ low: [], faced: [] });
    const ua = await measure(
      "contrast-ua.html",
      `${grounds} :is(.hw-label, .hw-table th) button { background: revert; border: revert; padding: revert }`,
    );
    expect(ua.low.length).toBeGreaterThan(0);
    expect(ua.faced.length).toBeGreaterThan(0);
  },
  limit(60_000),
);
