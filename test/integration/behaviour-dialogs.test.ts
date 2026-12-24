import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import type { Page } from "puppeteer-core";
import { DIALOG, active, page } from "./behaviour-fixtures";

const MENU = `<button id="b" popovertarget="m" aria-haspopup="menu" aria-expanded="false">Aktionen</button>
<div id="m" popover role="menu" class="hw-menu" aria-label="A"><button role="menuitem" class="hw-menu-item">Bearbeiten</button><button role="menuitem" class="hw-menu-item" disabled>Gesperrt</button><button role="menuitem" class="hw-menu-item">Löschen</button></div>`;

test(
  "a menu opens from its button and Escape returns focus to the button",
  async () => {
    const p = await page(MENU);
    const state = () =>
      p.$eval("#m", (m) => ({
        expanded: document.getElementById("b")?.getAttribute("aria-expanded"),
        open: m.matches(":popover-open"),
        active: document.activeElement?.textContent?.trim(),
      }));
    await p.focus("#b");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.activeElement?.matches("[role=menuitem]"));
    expect(await state()).toEqual({ expanded: "true", open: true, active: "Bearbeiten" });
    await p.keyboard.press("Escape");
    expect(await p.$eval("#m", (m) => m.matches(":popover-open"))).toBe(false);
    await p.waitForFunction(
      () => document.querySelector("#b")?.getAttribute("aria-expanded") === "false",
    );
    expect(await state()).toEqual({ expanded: "false", open: false, active: "Aktionen" });
    await p.close();
  },
  limit(30_000),
);

test(
  "the open menu walks enabled entries by arrow, boundary keys and typeahead",
  async () => {
    const p = await page(MENU);
    await p.focus("#b");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.activeElement?.matches("[role=menuitem]"));
    await p.keyboard.press("ArrowDown");
    expect(await active(p)).toBe("Löschen");
    await p.keyboard.press("Home");
    expect(await active(p)).toBe("Bearbeiten");
    await p.keyboard.press("End");
    expect(await active(p)).toBe("Löschen");
    await p.keyboard.press("b");
    expect(await active(p)).toBe("Bearbeiten");
    await p.close();
  },
  limit(30_000),
);

test(
  "a menu opened with ArrowUp starts on its last entry and sits under its button",
  async () => {
    const p = await page(MENU);
    await p.focus("#b");
    await p.keyboard.press("ArrowUp");
    await p.waitForFunction(() => document.activeElement?.matches("[role=menuitem]"));
    expect(await active(p)).toBe("Löschen");
    const [btn, menu] = await p.evaluate(
      () =>
        [
          browserDefined(document.querySelector("#b"), "menu button #b").getBoundingClientRect()
            .bottom,
          browserDefined(document.querySelector("#m"), "menu #m").getBoundingClientRect().top,
        ] as const,
    );
    expect(menu).toBeCloseTo(btn + 4, 0);
    await p.close();
  },
  limit(30_000),
);

test(
  "a context menu opens at the pointer and an entry's click closes it",
  async () => {
    const p = await page(
      `<div data-hw-context="m" id="row" style="height:100px">Zeile</div><div id="m" popover role="menu" class="hw-menu"><button role="menuitem" class="hw-menu-item">Eins</button></div>`,
    );
    await p.mouse.click(60, 60, { button: "right" });
    expect(await p.$eval("#m", (m) => m.matches(":popover-open"))).toBe(true);
    const left = await p.$eval("#m", (m) => (m as HTMLElement).getBoundingClientRect().left);
    expect(left).toBe(60);
    await p.click("#m button");
    expect(await p.$eval("#m", (m) => m.matches(":popover-open"))).toBe(false);
    await p.close();
  },
  limit(30_000),
);

test(
  "a dialog opens modal, holds focus, closes on Escape and returns focus to its opener",
  async () => {
    const p = await page(DIALOG);
    await p.click("#o");
    expect(await p.$eval("#d", (d) => d.matches(":modal"))).toBe(true);
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("i");
    await p.keyboard.press("Escape");
    expect(await p.$eval("#d", (d) => (d as HTMLDialogElement).open)).toBe(false);
    expect(await p.evaluate(() => document.activeElement?.id)).toBe("o");
    await p.close();
  },
  limit(30_000),
);

test(
  "a click on the backdrop closes it, unless data-hw-dismiss=none; data-hw-close closes it",
  async () => {
    const p = await page(DIALOG);
    await p.click("#o");
    await p.mouse.click(5, 5);
    expect(await p.$eval("#d", (d) => (d as HTMLDialogElement).open)).toBe(false);
    await p.$eval("#d", (d) => d.setAttribute("data-hw-dismiss", "none"));
    await p.click("#o");
    await p.mouse.click(5, 5);
    expect(await p.$eval("#d", (d) => (d as HTMLDialogElement).open)).toBe(true);
    await p.click("#c");
    expect(await p.$eval("#d", (d) => (d as HTMLDialogElement).open)).toBe(false);
    await p.close();
  },
  limit(30_000),
);

test(
  "a drag from inside the panel ending on the backdrop leaves the dialog open",
  async () => {
    const p = await page(DIALOG);
    await p.click("#o");
    const box = await p.$eval("#i", (i) => {
      const r = i.getBoundingClientRect();
      return { x: r.x + 2, y: r.y + 2 };
    });
    await p.mouse.move(box.x, box.y);
    await p.mouse.down();
    await p.mouse.move(5, 5);
    await p.mouse.up();
    expect(await p.$eval("#d", (d) => (d as HTMLDialogElement).open)).toBe(true);
    await p.close();
  },
  limit(30_000),
);

async function inlineDialogExit(dialog: HTMLDialogElement, closeWithButton: boolean) {
  const rect = () => {
    const { x, y, width, height } = dialog.getBoundingClientRect();
    return [x, y, width, height];
  };
  const state = () => ({
    animations: dialog.getAnimations().length,
    display: getComputedStyle(dialog).display,
  });
  const openRect = rect();
  const openDisplay = getComputedStyle(dialog).display;
  if (closeWithButton)
    browserDefined(dialog.querySelector("button"), "drawer close button").click();
  else dialog.close();
  for (const animation of dialog.getAnimations()) {
    animation.pause();
    animation.currentTime = 0;
  }
  const atClose = state();
  // The hidden dialog has no box. Restore only display to measure its closed-state layout.
  if (atClose.display === "none") dialog.style.display = openDisplay;
  const closeRect = rect();
  if (atClose.display === "none") dialog.style.removeProperty("display");
  await new Promise(requestAnimationFrame);
  return {
    atClose,
    nextFrame: state(),
    rectShift: Math.max(...closeRect.map((value, index) => Math.abs(value - openRect[index]))),
  };
}

test(
  "inline drawers close in place and can reopen with modal motion",
  async () => {
    const p = await page(
      `<div style="width:357px">
        <dialog class="hw-dialog" id="scripted" data-variant="drawer">Filter</dialog>
        <dialog open class="hw-dialog" id="parsed" data-variant="drawer">
          Filter <button data-hw-close>Schließen</button>
        </dialog>
      </div>`,
    );
    try {
      await p.setViewport({ width: 390, height: 844 });
      await p.$eval("dialog#scripted", async (dialog) => {
        const toggled = new Promise<void>((resolve) =>
          dialog.addEventListener("toggle", () => resolve(), { once: true }),
        );
        dialog.show();
        await toggled;
      });
      const closed = { animations: 0, display: "none" };
      const scripted = await p.$eval("dialog#scripted", inlineDialogExit, false);
      expect(scripted, "the show() drawer closes immediately").toMatchObject({
        atClose: closed,
        nextFrame: closed,
      });
      expect(scripted.rectShift).toBeLessThanOrEqual(1);

      const parsed = await p.$eval("dialog#parsed", inlineDialogExit, true);
      expect(parsed).toMatchObject({ atClose: closed, nextFrame: closed });
      expect(parsed.rectShift).toBeLessThanOrEqual(1);

      const modal = await p.$eval("dialog#scripted", async (dialog) => {
        const toggled = new Promise<void>((resolve) =>
          dialog.addEventListener("toggle", () => resolve(), { once: true }),
        );
        dialog.showModal();
        const properties = dialog
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((transition) => transition.transitionProperty);
        await toggled;
        return {
          slides: properties.includes("translate"),
          modal: dialog.matches(":modal"),
          inline: dialog.hasAttribute("data-hw-inline"),
        };
      });
      expect(modal).toEqual({ slides: true, modal: true, inline: false });
    } finally {
      await p.close();
    }
  },
  limit(30_000),
);

test(
  "dialog motion slides from its edge, preserves the sheet on exit and honours reduced motion",
  async () => {
    const p = await page(
      `${DIALOG}<dialog class="hw-dialog" id="drawer" data-variant="drawer" data-side="end">Filter</dialog>`,
    );
    const centre = await p.$eval("dialog#d", async (dialog) => {
      const pauseAt = async (time: number) => {
        const animations = document.getAnimations();
        for (const animation of animations) {
          animation.pause();
          animation.currentTime = time;
        }
        await Promise.all(animations.map((animation) => animation.ready));
        return animations;
      };
      const finish = async (animations: Animation[]) => {
        for (const animation of animations) animation.finish();
        await Promise.all(animations.map((animation) => animation.finished));
      };
      dialog.showModal();
      const entry = await pauseAt(0);
      const properties = entry
        .filter((animation) => animation instanceof CSSTransition)
        .map((transition) => transition.transitionProperty);
      const { translate, scale } = getComputedStyle(dialog);
      for (const animation of entry) animation.currentTime = 40;
      const entryOpacity = Number(getComputedStyle(dialog).opacity);
      await finish(entry);
      dialog.close();
      const exit = await pauseAt(60);
      const exitOpacity = Number(getComputedStyle(dialog).opacity);
      for (const animation of exit) animation.currentTime = 100;
      const retained = getComputedStyle(dialog).getPropertyValue("overlay");
      const scrim = Number(getComputedStyle(dialog, "::backdrop").opacity);
      await finish(exit);
      return {
        properties,
        rise: Number(translate.split(" ")[1]?.replace("px", "")),
        scale: Number(scale),
        entryOpacity,
        exitOpacity,
        retained,
        scrim,
        display: getComputedStyle(dialog).display,
        modal: document.querySelector(":modal") !== null,
      };
    });
    expect(centre.properties).toEqual(expect.arrayContaining(["translate", "scale"]));
    expect(
      {
        rises: centre.rise > 0,
        scalesFromPoint96: centre.scale === 0.96,
        opaqueOnEntry: centre.entryOpacity >= 0.7,
        transparentOnExit: centre.exitOpacity <= 0.3,
        scrimRetained: centre.scrim > 0,
        overlayDuringExit: centre.retained,
        displayAfterExit: centre.display,
        modalAfterExit: centre.modal,
      },
      JSON.stringify(centre),
    ).toEqual({
      rises: true,
      scalesFromPoint96: true,
      opaqueOnEntry: true,
      transparentOnExit: true,
      scrimRetained: true,
      overlayDuringExit: "auto",
      displayAfterExit: "none",
      modalAfterExit: false,
    });

    const drawer = await p.$eval("dialog#drawer", async (dialog) => {
      dialog.showModal();
      const entry = document.getAnimations();
      for (const animation of entry) {
        animation.pause();
        animation.currentTime = 0;
      }
      await Promise.all(entry.map((animation) => animation.ready));
      const { left, width } = dialog.getBoundingClientRect();
      for (const animation of entry) animation.finish();
      await Promise.all(entry.map((animation) => animation.finished));
      const distance = left - dialog.getBoundingClientRect().left;
      dialog.close();
      const exit = document.getAnimations();
      for (const animation of exit) animation.finish();
      await Promise.all(exit.map((animation) => animation.finished));
      return { distance, width };
    });
    expect(drawer.distance).toBeGreaterThanOrEqual(drawer.width);

    await p.setViewport({ width: 390, height: 844 });
    const distanceFromBottom = await p.$eval("dialog#d", async (dialog) => {
      dialog.showModal();
      const entry = document.getAnimations();
      for (const animation of entry) animation.finish();
      await Promise.all(entry.map((animation) => animation.finished));
      dialog.close();
      const exit = document.getAnimations();
      for (const animation of exit) {
        animation.pause();
        animation.currentTime = 0;
      }
      await Promise.all(exit.map((animation) => animation.ready));
      return Math.abs(innerHeight - dialog.getBoundingClientRect().bottom);
    });
    expect(distanceFromBottom).toBeLessThanOrEqual(1);
    await p.close();

    const reduced = await page(DIALOG, "de", true);
    expect(
      await reduced.$eval("dialog#d", (dialog) => {
        dialog.showModal();
        const animations = document.getAnimations().length;
        const { opacity, scale, translate } = getComputedStyle(dialog);
        return { animations, opacity, scale, translate };
      }),
    ).toEqual({ animations: 0, opacity: "1", scale: "none", translate: "none" });
    await reduced.close();
  },
  limit(30_000),
);

const LONG = "Donaudampfschifffahrtsgesellschaftskapitänsmützenhalterungsverordnung";
const KEYS = `<dl style="display:grid;grid-template-columns:auto auto;gap:.5rem 1.5rem;margin:0">${[
  "PageDown Space Shift",
  "PageUp Shift Space",
]
  .map(
    (k) =>
      `<dt style="display:flex;gap:.25rem">${k
        .split(" ")
        .map((x) => `<kbd class="hw-kbd">${x}</kbd>`)
        .join("")}</dt><dd style="margin:0">${LONG}</dd>`,
  )
  .join("")}</dl>`;
const fits = (p: Page, sel: string) =>
  p.$eval(sel, (d) => {
    const r = d.getBoundingClientRect();
    const box = d.matches(":modal")
      ? innerWidth
      : browserDefined(d.parentElement, "facts container").clientWidth;
    const lines = (e: Element) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return new Set([...range.getClientRects()].map((l) => Math.round(l.top))).size;
    };
    return {
      width: r.width <= box,
      scroll: d.scrollWidth <= d.clientWidth,
      whole: [...d.querySelectorAll(".hw-button, .hw-kbd")].every((e) => lines(e) === 1),
    };
  });
const FITS = { width: true, scroll: true, whole: true };
const ACTIONS = `<div class="hw-dialog-actions">${["Abbrechen", "Entwurf speichern", "Veröffentlichen"].map((b) => `<button class="hw-button">${b}</button>`).join("")}</div>`;

test(
  "a dialog fits its container in the flow and a phone when modal, its content wrapping",
  async () => {
    const p = await page(
      `<div style="width:357px"><dialog open class="hw-dialog" data-size="small" id="f"><h2 class="hw-dialog-title">${LONG}</h2><div class="hw-dialog-body">${LONG}<p style="width:2rem"><kbd class="hw-kbd">PageDown</kbd></p></div>${ACTIONS}</dialog></div>
<div class="hw-focus-ring"><dialog class="hw-dialog" data-size="large" id="m" aria-label="Tasten"><div class="hw-dialog-body">${KEYS}</div></dialog></div>`,
    );
    await p.setViewport({ width: 1280, height: 800 });
    expect(await fits(p, "#f")).toEqual(FITS);
    await p.setViewport({ width: 390, height: 800 });
    await p.keyboard.press("Tab");
    await p.$eval("#m", (d) => (d as HTMLDialogElement).showModal());
    expect(await fits(p, "#m")).toEqual(FITS);
    // A dialog holding no control takes the focus itself and draws no ring round the panel.
    expect(
      await p.$eval("#m", (d) => [d.matches(":focus-visible"), getComputedStyle(d).outlineStyle]),
    ).toEqual([true, "none"]);
    await p.close();
  },
  limit(30_000),
);

test(
  "a dialog holding no control draws no ring outside hw-focus-ring too",
  async () => {
    const p = await page(
      `<button id="b">Öffnen</button><dialog class="hw-dialog" id="n" aria-label="Tasten"><div class="hw-dialog-body">${KEYS}</div></dialog>`,
    );
    await p.keyboard.press("Tab");
    // Control: outside hw-focus-ring the browser draws its own ring on a focused control.
    expect(await p.$eval("#b", (b) => getComputedStyle(b).outlineStyle)).not.toBe("none");
    await p.$eval("#n", (d) => (d as HTMLDialogElement).showModal());
    expect(
      await p.$eval("#n", (d) => [d.matches(":focus-visible"), getComputedStyle(d).outlineStyle]),
    ).toEqual([true, "none"]);
    await p.close();
  },
  limit(30_000),
);
