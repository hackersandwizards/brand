import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "puppeteer-core";
import { open } from "../../scan/browser";
import { active, brand, browser, dir, page } from "./behaviour-fixtures";

const CLIPBOARD = () => {
  const w = window as unknown as {
    copied: string[];
    events: [string, boolean][];
    plan: Record<string, { fail?: boolean; ms?: number }>;
    exec: boolean;
  };
  Object.assign(w, { copied: [], events: [], plan: {}, exec: false });
  Object.defineProperty(navigator, "clipboard", {
    value: {
      writeText: async (t: string) => {
        const { fail, ms = 0 } = w.plan[t] ?? {};
        await new Promise((r) => setTimeout(r, ms));
        if (fail) throw new DOMException("denied", "NotAllowedError");
        w.copied.push(t);
      },
    },
  });
  document.execCommand = () => w.exec;
  document.addEventListener("hw-copy", (e) =>
    w.events.push([(e.target as HTMLElement).id, (e as CustomEvent<{ ok: boolean }>).detail.ok]),
  );
};
type Clip = { copied: string[]; events: [string, boolean][] };
const text = (p: Page, sel: string) => p.$eval(sel, (b) => b.textContent);
const settled = (p: Page, n: number) =>
  p.waitForFunction((k) => (window as unknown as Clip).events.length === k, {}, n);
const LINK_COPY = `<button id="a" data-hw-copy="https://example.org/a" hidden>Copy link</button>`;
const ADDRESS_COPY = `<button id="b" data-hw-copy="b@example.org" hidden>Copy address</button>`;
const TWO = LINK_COPY + ADDRESS_COPY;

test(
  "a copy button shows once wired, copies its text, says so on itself one at a time, and tells the page",
  async () => {
    const p = await page(TWO, "en");
    await p.evaluate(CLIPBOARD);
    expect(await p.$eval("#a", (b) => (b as HTMLElement).hidden)).toBe(false);
    await p.click("#a");
    await settled(p, 1);
    expect(
      await p.$eval("#a", (a) => ({
        label: a.textContent,
        status: document.querySelector("[data-hw-copy-status]")?.textContent,
      })),
    ).toEqual({ label: "Copied", status: "Copied" });
    await p.click("#b");
    await settled(p, 2);
    expect(
      await p.$$eval("[data-hw-copy]", (buttons) => buttons.map((b) => b.textContent)),
    ).toEqual(["Copy link", "Copied"]);
    expect(
      await p.evaluate(() => {
        const { copied, events } = window as unknown as Clip;
        return { copied, events };
      }),
    ).toEqual({
      copied: ["https://example.org/a", "b@example.org"],
      events: [
        ["a", true],
        ["b", true],
      ],
    });
    await p.close();
  },
  limit(30_000),
);

test(
  "clipboard fallback reports each outcome when a previously copied button fails",
  async () => {
    const p = await page(`<p>b@example.org</p>${TWO}`, "en");
    await p.evaluate(CLIPBOARD);
    await p.evaluate(() => {
      const w = window as unknown as { plan: object; exec: boolean };
      w.plan = { "https://example.org/a": { fail: true }, "b@example.org": { fail: true } };
      w.exec = true;
    });
    await p.click("#a");
    await settled(p, 1);
    expect(
      await p.$eval("#a", (button) => ({
        label: button.textContent,
        fields: document.querySelectorAll("textarea").length,
        focus: document.activeElement?.id,
      })),
    ).toEqual({ label: "Copied", fields: 0, focus: "a" });
    await p.evaluate(() => ((window as unknown as { exec: boolean }).exec = false));
    await p.click("#b");
    await settled(p, 2);
    expect(await text(p, "#b")).toBe("Copy failed: select the text");
    await p.click("#a");
    await settled(p, 3);
    expect(await text(p, "#a")).toBe("Copy failed");
    expect(await p.evaluate(() => (window as unknown as Clip).events)).toEqual([
      ["a", true],
      ["b", false],
      ["a", false],
    ]);
    await p.close();
  },
  limit(30_000),
);

test(
  "a failed copy leaves the button that still holds the clipboard reading Copied",
  async () => {
    const p = await page(TWO, "en");
    await p.evaluate(CLIPBOARD);
    await p.evaluate(() => {
      (window as unknown as { plan: object }).plan = { "b@example.org": { fail: true } };
    });
    await p.click("#a");
    await settled(p, 1);
    await p.click("#b");
    await settled(p, 2);
    expect(await text(p, "#a")).toBe("Copied");
    expect(await text(p, "#b")).toBe("Copy failed");
    await p.close();
  },
  limit(30_000),
);

test(
  "a failure that arrives after a later press still shows on its button",
  async () => {
    const p = await page(TWO, "en");
    await p.evaluate(CLIPBOARD);
    await p.evaluate(() => {
      (window as unknown as { plan: object }).plan = {
        "https://example.org/a": { fail: true, ms: 300 },
      };
    });
    await p.click("#a");
    await p.click("#b");
    await settled(p, 2);
    expect(await text(p, "#b")).toBe("Copied");
    expect(await text(p, "#a")).toBe("Copy failed");
    await p.close();
  },
  limit(30_000),
);

test(
  "a newer press of the same button decides what it says, whichever answers last",
  async () => {
    const p = await page(TWO, "en");
    await p.evaluate(CLIPBOARD);
    await p.evaluate(() => {
      (window as unknown as { plan: object }).plan = {
        "https://example.org/a": { fail: true, ms: 300 },
      };
    });
    await p.click("#a");
    await p.evaluate(() => {
      (window as unknown as { plan: object }).plan = {};
    });
    await p.click("#a");
    await settled(p, 2);
    expect(await text(p, "#a")).toBe("Copied");
    await p.close();
  },
  limit(30_000),
);

test(
  "a failure points at the text only where it stands outside the copy button",
  async () => {
    const p = await page(
      `<button id="a" data-hw-copy="b@example.org" hidden>b@example.org</button><p hidden>b@example.org</p>`,
      "en",
    );
    await p.evaluate(CLIPBOARD);
    await p.evaluate(() => {
      (window as unknown as { plan: object }).plan = { "b@example.org": { fail: true } };
    });
    await p.click("#a");
    await settled(p, 1);
    expect(await text(p, "#a")).toBe("Copy failed");
    await p.close();
  },
  limit(30_000),
);

const copyPage = async (body: string, script: string, head = "") => {
  const p = await browser.newPage();
  const f = join(dir, `${Math.random().toString(36).slice(2)}.html`);
  writeFileSync(
    f,
    `<!doctype html><html lang="de"><head>${head}</head><body>${body}<script src="copy.js"></script><script>${script}</script></body></html>`,
  );
  await open(p, pathToFileURL(f).href);
  return p;
};

test.each([
  {
    scenario: "a native refusal in an unsupported document",
    command: 'document.implementation.createDocument(null, "clipboard").execCommand("copy")',
    expected: { event: "hw-copy", detail: false, label: "Kopieren fehlgeschlagen" },
  },
  {
    scenario: "an unexpected clipboard error",
    command: '(() => { throw new DOMException("Clipboard fallback broke", "UnknownError"); })()',
    expected: {
      event: "error",
      detail: "UnknownError: Clipboard fallback broke",
      label: "Copy link",
    },
  },
])(
  "clipboard fallback reports $scenario and restores focus",
  async ({ command, expected }) => {
    const p = await copyPage(
      LINK_COPY,
      `
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
    });
    document.execCommand = () => ${command};
    HWCopy.copyButtons();
  `,
    );
    try {
      const outcome = await p.$eval(
        "button#a",
        (button) =>
          new Promise<{ event: string; detail: boolean | string }>((resolve) => {
            button.addEventListener(
              "hw-copy",
              (event) => {
                resolve({
                  event: event.type,
                  detail: (event as CustomEvent<{ ok: boolean }>).detail.ok,
                });
              },
              { once: true },
            );
            window.addEventListener(
              "error",
              (event) => {
                resolve({ event: event.type, detail: String(event.error) });
              },
              { once: true },
            );
            button.focus();
            button.click();
          }),
      );
      expect({ ...outcome, label: await text(p, "#a") }).toEqual(expected);
      expect(
        await p.evaluate(() => ({
          focus: document.activeElement?.id,
          fields: document.querySelectorAll("textarea").length,
        })),
      ).toEqual({ focus: "a", fields: 0 });
    } finally {
      await p.close();
    }
  },
  limit(30_000),
);

test(
  "copy.ts alone wires copy buttons with sr-only.css as its only stylesheet",
  async () => {
    const p = await copyPage(
      TWO,
      "HWCopy.copyButtons();",
      `<link rel="stylesheet" href="${brand("elements/sr-only.css")}">`,
    );
    await p.evaluate(CLIPBOARD);
    await p.click("#a");
    await settled(p, 1);
    expect(await text(p, "#a")).toBe("Kopiert");
    expect(await p.$$eval(".hw-toasts", (t) => t.length)).toBe(0);
    const region = await p.$eval("[data-hw-copy-status]", (r) => [
      r.className,
      r.getBoundingClientRect().width,
    ]);
    expect(region).toEqual(["hw-sr-only", 1]);
    await p.close();
  },
  limit(30_000),
);

test(
  "wiring copy buttons looks up the page a fixed number of times, however many there are",
  async () => {
    const lookups = async (n: number) => {
      const p = await copyPage(
        `<button data-hw-copy="x" hidden>Copy</button>`.repeat(n),
        `let calls = 0; for (const t of [Document.prototype, Element.prototype]) for (const k of ["querySelector", "querySelectorAll"]) { const q = t[k]; t[k] = function (...a) { calls++; return q.apply(this, a); }; } HWCopy.copyButtons(); window.calls = calls;`,
      );
      const calls = await p.evaluate(() => (window as unknown as { calls: number }).calls);
      await p.close();
      return calls;
    };
    const few = await lookups(2);
    expect(few).toBeGreaterThan(0);
    expect(await lookups(1000)).toBe(few);
  },
  limit(30_000),
);

test(
  "the copy live region exists before the first copy and moves into a modal as it opens",
  async () => {
    const p = await page(
      `${TWO}<dialog id="d"><button id="c" data-hw-copy="c" hidden>Copy</button></dialog>`,
    );
    // The region moves in the dialog's toggle and close events, which run after the call.
    const inside = (tag: string) =>
      p.waitForFunction(
        (t) => document.querySelector("[data-hw-copy-status]")?.parentElement?.tagName === t,
        { timeout: 5000 },
        tag,
      );
    expect(await p.$$eval("[data-hw-copy-status]", (r) => r.length)).toBe(1);
    await inside("BODY");
    await p.evaluate(() => (document.getElementById("d") as HTMLDialogElement).showModal());
    await inside("DIALOG");
    await p.evaluate(() => (document.getElementById("d") as HTMLDialogElement).close());
    await inside("BODY");
    await p.close();
  },
  limit(30_000),
);

test(
  "two bundles on one page wire each control once: one copy per press, one tab per arrow",
  async () => {
    const p = await copyPage(
      `<div role="tablist" class="hw-tabs"><button role="tab" class="hw-tab" id="t1" aria-selected="true">A</button><button role="tab" class="hw-tab" id="t2" aria-selected="false">B</button><button role="tab" class="hw-tab" id="t3" aria-selected="false">C</button></div>${TWO}<script src="b.js"></script><script src="b2.js"></script>`,
      "HW.enhance(); HW2.enhance(); HWCopy.copyButtons();",
    );
    await p.evaluate(CLIPBOARD);
    await p.click("#a");
    await p.waitForFunction(() => (window as unknown as Clip).events.length > 0);
    await new Promise((r) => setTimeout(r, 300));
    expect(await p.evaluate(() => (window as unknown as Clip).copied)).toEqual([
      "https://example.org/a",
    ]);
    expect(await p.evaluate(() => (window as unknown as Clip).events)).toEqual([["a", true]]);
    await p.focus("#t1");
    await p.keyboard.press("ArrowRight");
    expect(await active(p)).toBe("B");
    await p.close();
  },
  limit(30_000),
);

test(
  "a lone copyButton call wires its button and sets up the live region",
  async () => {
    const p = await copyPage(TWO, `HWCopy.copyButton(document.getElementById("a"));`);
    expect(await p.$$eval("[data-hw-copy-status]", (r) => r.length)).toBe(1);
    expect(await p.$$eval("button", (b) => b.map((x) => x.hidden))).toEqual([false, true]);
    await p.close();
  },
  limit(30_000),
);
