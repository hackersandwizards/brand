import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { pathToFileURL } from "node:url";
import own from "../../package.json";
import { installElementDom } from "../../scan/element-dom";
import { elementStyleRules, OWNS } from "../../scan/element-properties";
import { ELEMENT_CSS, ELEMENTS, SETTINGS, TOKENS } from "../../scan/element-rules";
import { measurePage, TOLERANCE } from "../../scan/element-page";
import { focusAll, open } from "../../scan/browser";
import { DEMOS } from "../../catalog/element-demos";
import { browser, file, only, targetFile } from "./elements-fixtures";

// A hidden element draws nothing, so it is not measured; the same markup shown is.
test(
  "an element carrying hidden, or inside one, is not measured",
  async () => {
    const drift = `<style>.hw-card { border-radius: 0 }</style>`;
    const tile = `<div data-hw-tile="label" data-hw-version="${own.version}">${DEMOS.label}</div>`;
    const hidden = await measurePage(
      browser,
      targetFile(
        "hidden.html",
        only(
          `${drift}${tile}<div class="hw-card" hidden>a</div><div hidden><div class="hw-card">b</div></div>`,
        ),
      ),
    );
    expect(hidden.findings).toEqual([]);
    expect(hidden.seen).toEqual(["label"]);
    const shown = await measurePage(
      browser,
      targetFile(
        "shown.html",
        only(`${drift}${tile}<div class="hw-card">a</div><div><div class="hw-card">b</div></div>`),
      ),
    );
    expect(shown.findings.filter((f) => f.element === "card").length).toBeGreaterThan(0);
  },
  limit(60_000),
);

// A page that focuses an element (a story's focused state) draws its focus rules; the reference
// is read holding focus too.
test(
  "a focused element is measured against its focused reference",
  async () => {
    const tile = `<div data-hw-tile="icon-button" data-hw-version="${own.version}">${DEMOS["icon-button"]}</div>`;
    const page = (theme: string) =>
      only(
        `<div data-theme="${theme}">${tile}<button class="hw-icon-button" data-tone="danger" aria-label="Entfernen"><svg viewBox="0 0 20 20"></svg></button></div><script>document.querySelector('[data-tone="danger"]').focus({ focusVisible: true })</script>`,
        "hw-focus-ring",
      );
    for (const theme of ["light", "dark"]) {
      const r = await measurePage(browser, targetFile(`focused-${theme}.html`, page(theme)));
      expect(r.findings).toEqual([]);
    }
    // Control: a surface's own focus colour on the same button is still red.
    const drift = await measurePage(
      browser,
      targetFile(
        "focused-drift.html",
        page("light").replace(
          "</body>",
          "<style>.hw-icon-button:focus-visible { color: rgb(0, 128, 0) }</style></body>",
        ),
      ),
    );
    expect(drift.findings.map((f) => f.prop)).toContain("color");
  },
  limit(60_000),
);

// The reference is built from the instance as it was before any reference went in beside an
// element inside it, so the focused node keeps its place; and the lone box's target is measured.
test(
  "a focused node after an element in the same parent is read at its own place; a shrunk target is red",
  async () => {
    const card = `<div data-theme="light"><div class="hw-card"><span class="hw-label">Kurs</span><button class="hw-icon-button" data-tone="danger" aria-label="Entfernen"><svg viewBox="0 0 20 20"></svg></button></div></div>`;
    const focused = await measurePage(
      browser,
      targetFile(
        "focused-nested.html",
        only(
          `${card}<script>document.querySelector('[data-tone="danger"]').focus({ focusVisible: true })</script>`,
          "hw-focus-ring",
        ),
      ),
    );
    expect(focused.findings).toEqual([]);
    const target = (css: string) =>
      measurePage(
        browser,
        targetFile(
          "target-drift.html",
          only(
            `<style>${css}</style><label class="hw-check-target"><input type="checkbox" class="hw-check" aria-label="Erledigt"></label>`,
          ),
        ),
      );
    expect((await target("")).findings).toEqual([]);
    expect(
      (await target(".hw-check-target { min-width: 24px; min-height: 24px }")).findings.map(
        (f) => f.prop,
      ),
    ).toEqual(["width", "height"]);
  },
  limit(60_000),
);

test(
  "a reference focuses the matching descendant beyond an earlier measured sibling",
  async () => {
    const css = ".target { color: rgb(4, 5, 6) } .target:focus-visible { color: rgb(1, 2, 3) }";
    const html = `<!doctype html><style>${css}</style><div class="sample"><span class="sibling">Before</span><button class="target">Focus</button></div>`;
    const tab = await browser.newPage();
    try {
      await open(tab, pathToFileURL(file("reference-focus-descendant.html", html)).href);
      await tab.$eval("button", (button) => button.focus({ focusVisible: true }));
      const dom = await installElementDom(tab);
      try {
        const result = await dom.evaluate(
          (api, css) =>
            api.compare({
              css,
              selectors: { label: ".sibling", card: ".sample" },
              styles: {
                label: { own: [], parts: [] },
                card: { own: [], parts: [{ selector: ".target", properties: ["color"] }] },
              },
              tokens: {},
              settings: [],
              tolerance: 0.02,
            }),
          css,
        );
        expect(result.findings).toEqual([]);
        expect(await tab.$eval("button", (button) => document.activeElement === button)).toBe(true);
      } finally {
        await dom.dispose();
      }
    } finally {
      await tab.close();
    }
  },
  limit(60_000),
);

const FOCUS_TRAP_HTML = only(
  `<style>#trap:focus { background-color: red !important }</style>
  <div data-hw-tile="focus-ring"><button type="button" id="trap" class="hw-button">Save</button></div>`,
  "hw-focus-ring",
);
const FOCUS_TRAP_RULES = {
  css: ELEMENT_CSS,
  selectors: ELEMENTS,
  styles: elementStyleRules(OWNS),
  settings: SETTINGS,
  tolerance: TOLERANCE,
  tokens: TOKENS,
};

test(
  "probing focus-ring blurs an unfocused button before later reads and leaves document.activeElement unfocused",
  async () => {
    const tab = await browser.newPage();
    try {
      await tab.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      const cdp = await focusAll(tab);
      try {
        await open(tab, pathToFileURL(file("focus-probe-out.html", FOCUS_TRAP_HTML)).href);
        const before = await tab.evaluate(() => document.activeElement === document.body);
        const dom = await installElementDom(tab);
        try {
          const result = await dom.evaluate((api, r) => api.compare(r), FOCUS_TRAP_RULES);
          const after = await tab.evaluate(() => document.activeElement === document.body);
          expect(before).toBe(true);
          expect(result.findings.filter((f) => f.prop === "background-color")).toEqual([]);
          expect(after).toBe(true);
        } finally {
          await dom.dispose();
        }
      } finally {
        await cdp.detach();
      }
    } finally {
      await tab.close();
    }
  },
  limit(60_000),
);

test(
  "probing focus-ring preserves an already focused button so its focus-only fill finding is reported and focus stays",
  async () => {
    const tab = await browser.newPage();
    try {
      await tab.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      const cdp = await focusAll(tab);
      try {
        await open(tab, pathToFileURL(file("focus-probe-in.html", FOCUS_TRAP_HTML)).href);
        await tab.$eval("#trap", (el) => (el as HTMLElement).focus());
        const before = await tab.evaluate(
          () => document.activeElement === document.getElementById("trap"),
        );
        const dom = await installElementDom(tab);
        try {
          const result = await dom.evaluate((api, r) => api.compare(r), FOCUS_TRAP_RULES);
          const after = await tab.evaluate(
            () => document.activeElement === document.getElementById("trap"),
          );
          expect(before).toBe(true);
          expect(
            result.findings
              .filter((f) => f.prop === "background-color")
              .map((f) => [f.element, f.got]),
          ).toEqual([["button", "rgb(255, 0, 0)"]]);
          expect(after).toBe(true);
        } finally {
          await dom.dispose();
        }
      } finally {
        await cdp.detach();
      }
    } finally {
      await tab.close();
    }
  },
  limit(60_000),
);
