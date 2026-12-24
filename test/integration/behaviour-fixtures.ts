import { defined } from "@hackersandwizards/scaffolding/defined";
import { afterAll, beforeAll } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Browser, Page } from "puppeteer-core";
import { launch, open } from "../../scan/browser";
import { ROOT } from "../../scripts/git";

export let browser: Browser;
export const dir = mkdtempSync(join(tmpdir(), "brand-behaviour-"));
export const brand = (f: string) => pathToFileURL(join(ROOT, f)).href;
const bundle = async (src: string, global: string, out: string) => {
  const entry = join(dir, `${out}.entry.ts`);
  writeFileSync(
    entry,
    `import * as ${global} from ${JSON.stringify(join(ROOT, src))}; Object.assign(window, { ${global} });`,
  );
  const built = await Bun.build({ entrypoints: [entry], format: "iife" });
  writeFileSync(join(dir, out), await defined(built.outputs[0], `bundle for ${src}`).text());
};
await bundle("elements/behaviour.ts", "HW", "b.js");
await bundle("elements/copy.ts", "HWCopy", "copy.js");
await bundle("elements/form.ts", "HWForm", "form.js");
await bundle("elements/carousel.ts", "HWCarousel", "carousel.js");
await bundle("elements/behaviour.ts", "HW2", "b2.js");
export const css = ["generated/tokens.root.css", "elements/elements.css"]
  .map((f) => `<link rel="stylesheet" href="${brand(f)}">`)
  .join("");
export const page = async (body: string, lang = "de", reduce = false): Promise<Page> => {
  const p = await browser.newPage();
  await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
  if (reduce) await p.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const f = join(dir, `${Math.random().toString(36).slice(2)}.html`);
  writeFileSync(
    f,
    `<!doctype html><html lang="${lang}"><head>${css}</head><body data-hw-scale="dense" style="margin: 2rem">${body}<script src="b.js"></script><script>HW.enhance();</script></body></html>`,
  );
  await open(p, pathToFileURL(f).href);
  return p;
};
export const active = (p: Page) =>
  p.evaluate(() => document.activeElement?.textContent?.trim() ?? "");
export const attr = (p: Page, sel: string, a: string) =>
  p.$eval(sel, (e, n) => e.getAttribute(n as string), a);

beforeAll(async () => {
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
});

export const DIALOG = `<button id="o" data-hw-open="d">Öffnen</button><dialog class="hw-dialog" id="d"><input id="i"><button data-hw-close id="c">Zu</button></dialog>`;

// The carousel's long timers (the step and the reader's hold), captured so a test fires them
// itself; shorter ones run as usual.
export const CAPTURE_TIMERS = `<script>{
  const [set, clear] = [setTimeout.bind(window), clearTimeout.bind(window)];
  let n = 1e6;
  window.timers = new Map();
  window.setTimeout = (f, ms, ...a) => (ms >= 1000 ? (window.timers.set(++n, [f, ms]), n) : set(f, ms, ...a));
  window.clearTimeout = (id) => window.timers.delete(id) || clear(id);
}</script>`;
export type Timers = { timers: Map<number, [() => void, number]> };
export const fire = (p: Page) =>
  p.evaluate(() => {
    const { timers } = window as unknown as Timers;
    const due = [...timers];
    timers.clear();
    for (const [, [f]] of due) f();
    return {
      delays: due.map(([, [, ms]]) => Math.round(ms / 1000)),
      held: document.querySelector(".hw-carousel")?.hasAttribute("data-hw-held"),
      position: [...document.querySelectorAll(".hw-carousel-dot")].findIndex((dot) =>
        dot.hasAttribute("aria-current"),
      ),
    };
  });
