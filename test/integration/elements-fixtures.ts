import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { afterAll, beforeAll, expect, test } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser } from "puppeteer-core";
import own from "../../package.json";
import { ELEMENTS } from "../../scan/element-rules";
import { elementPage, measurePage } from "../../scan/element-page";
import { launch } from "../../scan/browser";
import { DEMOS } from "../../catalog/element-demos";
import { ROOT } from "../../scripts/git";
import { DRIFT } from "../element-drift";

// Every element in every scale and theme, as a spoke's page shows it: tiles holding the samples.
export const brand = (f: string) => pathToFileURL(join(ROOT, f)).href;
const tiles = Object.keys(ELEMENTS)
  .map(
    (name) =>
      `<div data-hw-tile="${name}" data-hw-version="${own.version}">${DEMOS[name] ?? ""}</div>`,
  )
  .join("\n");
export const page = (css = "") => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("elements/elements.css")}">
<style>body { font-family: var(--font-sans); } [data-hw-exception] td { padding-left: 9px } ${css}</style></head>
<body class="hw-focus-ring">
${["screen", "dense", "print", "stage"]
  .flatMap((scale) =>
    ["light", "dark"].map((theme) => {
      // A shared radio group unchecks earlier samples during parsing, starting a colour transition.
      const samples = tiles.replaceAll('name="demo-topic"', `name="demo-topic-${scale}-${theme}"`);
      return `<section data-hw-scale="${scale}" data-theme="${theme}">${theme === "light" ? samples : samples.replaceAll("data-hw-tile", "data-hw-sample")}</section>`;
    }),
  )
  .join("\n")}
<div data-hw-exception="total-band"><table class="hw-table"><tr><td>Sum</td></tr></table></div>
</body></html>`;

export const only = (body: string, bodyClass = "", sheets: string[] = []) =>
  `<!doctype html><html><head>${["generated/tokens.root.css", "elements/elements.css", ...sheets].map((f) => `<link rel="stylesheet" href="${brand(f)}">`).join("")}</head><body class="${bodyClass}">${body}</body></html>`;

export const dir = mkdtempSync(join(tmpdir(), "brand-elements-"));
export const file = (name: string, html: string) => {
  writeFileSync(join(dir, name), html);
  return join(dir, name);
};

/** A fixture page with a resolved navigation URL and its report name. */
export const targetFile = (name: string, html: string) => elementPage(file(name, html));

export let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
});

const driftGroups = {
  controls: [
    "icon-button",
    "button",
    "field",
    "check",
    "form-field",
    "switch",
    "range",
    "error-summary",
    "segmented",
    "choice",
    "search",
    "stepper",
    "kbd",
    "pagination",
  ],
  navigation: [
    "link",
    "focus-ring",
    "arrow-link",
    "breadcrumb",
    "nav",
    "dialog",
    "drawer",
    "menu",
    "popover",
    "command",
    "tabs",
    "disclosure",
    "tree",
  ],
  feedback: [
    "label",
    "pill",
    "callout",
    "status",
    "label-box",
    "tooltip",
    "toast",
    "progress",
    "spinner",
    "skeleton",
    "empty",
    "accordion",
    "carousel",
    "player",
  ],
};

export function testDrift(group: keyof typeof driftGroups | "content") {
  const cases = Object.entries(DRIFT).filter(([name]) => {
    const entry = Object.entries(driftGroups).find(([, names]) => names.includes(name));
    return (entry?.[0] ?? "content") === group;
  });
  test.each(cases)(
    "a drifted %s is red",
    async (name, css) => {
      const r = await measurePage(browser, targetFile(`drift-${name}.html`, page(css)));
      expect(r.findings.some((f) => f.element === name)).toBe(true);
    },
    limit(60_000),
  );
}
