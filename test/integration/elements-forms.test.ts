import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import own from "../../package.json";
import { elementPage, measurePage } from "../../scan/element-page";
import { open } from "../../scan/browser";
import type { Csp } from "../../scan/browser-csp";
import { DEMOS } from "../../catalog/element-demos";
import { brand, browser, dir, file, only, page, targetFile } from "./elements-fixtures";

test(
  "a joined field row is measured joined",
  async () => {
    const joined =
      '<div class="hw-field-row" data-joined><input class="hw-field" aria-label="Suche"><button type="button" class="hw-button">Go</button></div>';
    const r = await measurePage(
      browser,
      targetFile("joined.html", page().replace("</body>", `${joined}</body>`)),
    );
    expect(r.findings).toEqual([]);
  },
  limit(60_000),
);

// The consumer's policy (brand-elements.json "csp") applies while a page renders: the form field's
// error icon is a data: image, which a policy whose img-src leaves out data: refuses.
const POLICY = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'";
const formPage = () =>
  file(
    "csp.html",
    only(
      `<div data-hw-tile="form-field" data-hw-version="${own.version}">${DEMOS["form-field"]}</div>`,
    ),
  );
test(
  "a policy refusing data: images is red on the form field's error icon, green with img-src data:",
  async () => {
    const url = formPage();
    const red = await measurePage(browser, { ...elementPage(url), csp: POLICY });
    expect(red.refused).toContainEqual({
      page: url,
      element: "p.hw-form-error::before",
      source: "data",
      directive: "img-src",
    });
    const green = await measurePage(browser, { ...elementPage(url), csp: `${POLICY} data:` });
    expect(green.refused).toEqual([]);
    expect(green.findings).toEqual([]);
  },
  limit(60_000),
);

test(
  "brand-elements fails on a source the policy in brand-elements.json refuses, naming page, element and source",
  () => {
    const url = formPage();
    // The CLI reads the consumer's tree from git.
    const repo = join(dir, "csp-repo");
    mkdirSync(repo);
    Bun.spawnSync(["git", "init", "-q"], { cwd: repo });
    const run = (csp: Csp) => {
      writeFileSync(join(repo, "brand-elements.json"), JSON.stringify({ pages: [url], csp }));
      return Bun.spawnSync(["bun", join(import.meta.dir, "../../scan/elements.ts")], { cwd: repo });
    };
    const red = run(POLICY);
    expect(red.exitCode).toBe(1);
    expect(red.stderr.toString()).toContain(
      `${url} p.hw-form-error::before: the page's Content-Security-Policy refuses data (img-src)`,
    );
    expect(run(`${POLICY} data:`).stderr.toString()).not.toContain("refuses");
    const outside = run({ "**/elsewhere.html": POLICY });
    expect(outside.exitCode).not.toBe(0);
    expect(outside.stderr.toString()).toContain('"csp": no glob matches');
  },
  limit(60_000),
);

// On a phone the unjoined row stacks; inside a form field its button goes under the error message,
// which stays next to the field it is about. Outside a form field, and on a desktop, the row keeps
// field and button together.
const fieldRow = (id: string) =>
  `<div class="hw-field-row"><input class="hw-field" id="${id}-in" aria-invalid="true"><button class="hw-button" id="${id}-btn" type="submit">Prüfen</button></div>`;
const fieldWithError = `<div class="hw-form-field">${fieldRow("ff")}<p class="hw-form-error" id="ff-err">Gebt eine ID ein.</p></div>`;

async function fieldEdges(width: number, fixture: { name: string; body: string; ids: string[] }) {
  const tab = await browser.newPage();
  await tab.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
  try {
    const html = only(`<div data-hw-scale="screen">${fixture.body}</div>`);
    await open(tab, pathToFileURL(file(`field-row-${fixture.name}.html`, html)).href);
    await tab.setViewport({ width, height: 800 });
    return await tab.evaluate(
      (ids) =>
        Object.fromEntries(
          ids.map((id) => {
            const box = browserDefined(
              document.getElementById(id),
              `field edge probe #${id}`,
            ).getBoundingClientRect();
            return [id, { top: box.top, bottom: box.bottom }];
          }),
        ),
      fixture.ids,
    );
  } finally {
    await tab.close();
  }
}

test(
  "a stacked form field on a phone puts the error between the field and button",
  async () => {
    const phone = await fieldEdges(390, {
      name: "phone-form",
      body: fieldWithError,
      ids: ["ff-in", "ff-err", "ff-btn"],
    });
    const field = defined(phone["ff-in"], "field bounds");
    const error = defined(phone["ff-err"], "field error bounds");
    const button = defined(phone["ff-btn"], "form button bounds");
    expect(field.bottom < error.top).toBe(true);
    expect(error.bottom < button.top).toBe(true);
    expect(button.top - error.bottom).toBeCloseTo(12, 1);
  },
  limit(60_000),
);

test(
  "a bare field row on a phone leaves 0.75rem between the field and the stacked button",
  async () => {
    const phone = await fieldEdges(390, {
      name: "phone-bare",
      body: fieldRow("bare"),
      ids: ["bare-in", "bare-btn"],
    });
    const button = defined(phone["bare-btn"], "bare button bounds");
    const field = defined(phone["bare-in"], "bare field bounds");
    expect(button.top - field.bottom).toBeCloseTo(12, 1);
  },
  limit(60_000),
);

test(
  "a form field on a desktop keeps the field and button inline above the error",
  async () => {
    const desk = await fieldEdges(1280, {
      name: "desktop-form",
      body: fieldWithError,
      ids: ["ff-in", "ff-err", "ff-btn"],
    });
    const button = defined(desk["ff-btn"], "form button bounds");
    const field = defined(desk["ff-in"], "field bounds");
    const error = defined(desk["ff-err"], "field error bounds");
    expect(button.top).toBe(field.top);
    expect(error.top > button.bottom).toBe(true);
  },
  limit(60_000),
);

// A disabled button keeps its look under the pointer, teal and purple, primary and secondary, day and night.
test(
  "a disabled button does not change on hover, on day or night",
  async () => {
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    const buttons = ["", ' data-hue="purple"']
      .flatMap((hue) =>
        ["", ' data-variant="secondary"'].map(
          (v) => `<button class="hw-button"${hue}${v} disabled>Go</button>`,
        ),
      )
      .join("");
    await open(
      p,
      pathToFileURL(
        file(
          "button-disabled.html",
          only(
            `<div data-hw-scale="screen">${buttons}</div><div data-theme="dark" data-hw-scale="screen">${buttons}</div>`,
          ),
        ),
      ).href,
    );
    const n = await p.$$eval(".hw-button", (b) => b.length);
    for (let i = 0; i < n; i++) {
      const look = () =>
        p.$$eval(
          ".hw-button",
          (b, i) => {
            const s = getComputedStyle(browserDefined(b[i], `disabled button ${i}`));
            return [s.backgroundColor, s.borderTopColor, s.color, s.opacity, s.cursor];
          },
          i,
        );
      await p.mouse.move(0, 0);
      const rest = await look();
      await defined((await p.$$(".hw-button"))[i], "disabled button to hover").hover();
      expect(await look()).toEqual(rest);
      expect(rest.slice(3)).toEqual(["0.5", "not-allowed"]);
    }
    await p.close();
  },
  limit(60_000),
);

// The target is the label: an option row and a lone box's label are 32 px under a mouse and 44 px
// on a touch screen, at the screen and dense scales; paper and stage keep the line.
test(
  "an option row and a lone box's label are the target, 32 px by mouse, 44 px by touch",
  async () => {
    const body = ["screen", "dense", "print"]
      .map(
        (scale) =>
          `<div data-hw-scale="${scale}"><fieldset class="hw-form-field"><legend class="hw-form-label">Rolle</legend><label><input type="radio" class="hw-check"> Trainer</label></fieldset><label class="hw-check-target"><input type="checkbox" class="hw-check" aria-label="Erledigt"></label></div>`,
      )
      .join("");
    const url = pathToFileURL(file("target.html", only(body))).href;
    const sizes = async (touch: boolean) => {
      const p = await browser.newPage();
      await p.emulate({
        viewport: { width: 800, height: 600, isMobile: touch, hasTouch: touch },
        userAgent: "",
      });
      await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
      await open(p, url);
      const out = await p.$$eval("[data-hw-scale]", (scales) =>
        scales.map((s) => {
          const row = browserDefined(
            s.querySelector(".hw-form-field > label"),
            "form field label",
          ).getBoundingClientRect();
          const lone = browserDefined(
            s.querySelector(".hw-check-target"),
            "checkbox target",
          ).getBoundingClientRect();
          return [Math.round(row.height), Math.round(lone.width), Math.round(lone.height)];
        }),
      );
      await p.close();
      return out;
    };
    const [mouse, touch] = [await sizes(false), await sizes(true)];
    expect(mouse.slice(0, 2)).toEqual([
      [32, 32, 32],
      [32, 32, 32],
    ]);
    expect(touch.slice(0, 2)).toEqual([
      [44, 44, 44],
      [44, 44, 44],
    ]);
    // Control: paper keeps the option at its line and the lone box at its own size.
    expect(defined(mouse[2], "paper checkbox target size")[0]).toBeLessThan(32);
    expect(touch[2]).toEqual(mouse[2]);
  },
  limit(60_000),
);

/** `read` run on a page holding `html` at 1440 px by mouse, then at 390 px on a touch screen. */
const byPointer = async <T>(name: string, html: string, read: () => T) => {
  const url = pathToFileURL(file(name, html)).href;
  const out: Awaited<T>[] = [];
  for (const touch of [false, true]) {
    const p = await browser.newPage();
    await p.emulate({
      viewport: { width: touch ? 390 : 1440, height: 900, isMobile: touch, hasTouch: touch },
      userAgent: "",
    });
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await open(p, url);
    out.push(await p.evaluate(read));
    await p.close();
  }
  return out as [Awaited<T>, Awaited<T>];
};

// A filter bar sets choices beside selects: in dense the choice, the field and the field select
// stand one height, the control height by mouse, the touch floor on a touch screen.
test(
  "in dense a choice, a field and a field select stand 38 px by mouse, 44 px by touch",
  async () => {
    const bar = `<div class="hw-choices"><button type="button" class="hw-choice" aria-pressed="true">Alle</button></div><select class="hw-field hw-select" aria-label="Thema"><option>Alle</option></select><input class="hw-field" aria-label="Suche">`;
    const heights = await byPointer(
      "control-height.html",
      only(
        ["light", "dark"]
          .map((t) => `<div data-hw-scale="dense" data-theme="${t}">${bar}</div>`)
          .join(""),
      ),
      () =>
        [...document.querySelectorAll(".hw-choice, .hw-field")].map((e) =>
          Math.round(e.getBoundingClientRect().height),
        ),
    );
    expect(heights).toEqual([Array<number>(6).fill(38), Array<number>(6).fill(44)]);
  },
  limit(30_000),
);

// The night field's fill is a colour only, so the select keeps one chevron at every scale, in a
// joined row too, and a surface loading select.css before field.css keeps it; a read-only
// combobox shows none.
test(
  "a select and a combobox keep one chevron, no-repeat, at every scale, day and night",
  async () => {
    const set = `<select class="hw-field hw-select" aria-label="Thema"><option>Alle</option></select><input class="hw-field hw-select" list="t" aria-label="Thema"><datalist id="t"></datalist><div class="hw-field-row" data-joined><select class="hw-field hw-select" aria-label="Ort"><option>Alle</option></select><button type="button">Los</button></div><input class="hw-field hw-select" list="t" readonly aria-label="Fest">`;
    const body = ["screen", "dense", "print", "stage"]
      .flatMap((s) =>
        ["light", "dark"].map((t) => `<div data-hw-scale="${s}" data-theme="${t}">${set}</div>`),
      )
      .join("");
    const reversed = `<!doctype html><html><head>${["generated/tokens.root.css", "elements/scales.css", "elements/select.css", "elements/field.css"].map((f) => `<link rel="stylesheet" href="${brand(f)}">`).join("")}</head><body>${body}</body></html>`;
    for (const [name, html] of [
      ["chevron.html", only(body)],
      ["chevron-reversed.html", reversed],
    ] as const) {
      const p = await browser.newPage();
      await open(p, pathToFileURL(file(name, html)).href);
      const repeats = await p.$$eval(".hw-select:not([readonly])", (els) =>
        els.map((e) => {
          const cs = getComputedStyle(e);
          return { repeat: cs.backgroundRepeat, chevron: cs.backgroundImage.startsWith("url(") };
        }),
      );
      const readOnly = await p.$$eval(".hw-select[readonly]", (els) => [
        ...new Set(els.map((e) => getComputedStyle(e).backgroundImage)),
      ]);
      await p.close();
      expect(repeats).toEqual(
        Array.from({ length: 24 }, () => ({ repeat: "no-repeat", chevron: true })),
      );
      expect([name, ...readOnly]).toEqual([name, "none"]);
    }
  },
  limit(30_000),
);

// The form elements take the small corner of the scale, the brand corner staying on blocks and a
// button standing alone.
test(
  "a field, select, textarea, file field, joined row and the button beside a field take the small corner",
  async () => {
    const set = `${DEMOS.field}<a class="hw-button" href="#">Allein</a>`;
    const body = ["screen", "dense", "print", "stage"]
      .map(
        (s) =>
          `<div data-hw-scale="${s}"><span class="probe" style="border-radius: var(--hw-corner-sm)"></span><span class="brand" style="border-radius: var(--hw-card-corner)"></span>${set}</div>`,
      )
      .join("");
    const p = await browser.newPage();
    await p.evaluateOnNewDocument(`globalThis.browserDefined = ${defined.toString()}`);
    await open(
      p,
      pathToFileURL(file("form-corner.html", only(body, "", ["tokens/print.css"]))).href,
    );
    const corners = await p.$$eval("[data-hw-scale]", (scales) =>
      scales.map((s) => {
        const r = (e: Element) => getComputedStyle(e).borderRadius;
        const sm = r(browserDefined(s.querySelector(".probe"), "small corner probe"));
        const brandRadius = r(browserDefined(s.querySelector(".brand"), "brand corner probe"));
        const form = [
          ...s.querySelectorAll(
            ".hw-field:not(.hw-field-row[data-joined] > *), .hw-field-row[data-joined], .hw-field-row > .hw-button",
          ),
        ];
        return {
          off: form.filter((e) => r(e) !== sm).map((e) => e.outerHTML.slice(0, 60)),
          count: form.length,
          alone:
            r(browserDefined(s.querySelector(":scope > a.hw-button"), "standalone form button")) ===
            brandRadius,
          differ: sm !== brandRadius,
        };
      }),
    );
    await p.close();
    for (const c of corners)
      expect(c).toEqual({ off: [], count: c.count, alone: true, differ: true });
    expect(defined(corners[0], "first scale form corners").count).toBeGreaterThan(8);
  },
  limit(30_000),
);

// Every mark of a check list stands on one vertical axis at one row pitch in every scale, the box
// without text beside it included, while its target keeps its size.
test(
  "the marks of a check list share one axis and one pitch in every scale, by mouse and touch",
  async () => {
    const body = ["screen", "dense", "print", "stage"]
      .map((s) => `<div data-hw-scale="${s}">${DEMOS.check}</div>`)
      .join("");
    const [mouse, touch] = await byPointer("check-column.html", only(body), () =>
      [...document.querySelectorAll("[data-hw-scale]")].map((s) => {
        const boxes = [...s.querySelectorAll(".hw-check")].map((e) => e.getBoundingClientRect());
        const mid = (b: DOMRect) => [b.left + b.width / 2, b.top + b.height / 2] as const;
        const centres = boxes.map(mid);
        const pitches = centres
          .slice(1)
          .map(
            ([, y], i) =>
              Math.round((y - browserDefined(centres[i], "preceding checkbox center")[1]) * 4) / 4,
          );
        const target = browserDefined(
          s.querySelector(".hw-check-target"),
          "checkbox target",
        ).getBoundingClientRect();
        return {
          axes: [...new Set(centres.map(([x]) => Math.round(x * 4) / 4))].length,
          pitches: [...new Set(pitches)].length,
          target: Math.round(target.width),
        };
      }),
    );
    const one = { axes: 1, pitches: 1 };
    expect(mouse).toEqual([32, 32, 16, 16].map((target) => ({ ...one, target })));
    expect(touch).toEqual([44, 44, 16, 16].map((target) => ({ ...one, target })));
  },
  limit(30_000),
);
