import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { failing, measureMarkers } from "../../scan/markers";
import { ZOOM, all, brand, browser, file, show } from "./markers-fixtures";

// prose.css's task checkbox, boxed and read-only (the tick alone), at line heights 1.25 to 2,
// tight and loose, up to 16px text (a larger box is no marker to brand-markers), against the fixed
// top it replaced (0.87 to 2.87px off). The read-only tick drawn from the box's own path read 0.63
// to 0.79px low.
const tasks = (css: string) => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${brand("generated/tokens.root.css")}">
<link rel="stylesheet" href="${brand("tokens/print.css")}">
<link rel="stylesheet" href="${brand("tokens/marker.css")}">
<link rel="stylesheet" href="${brand("elements/prose.css")}">
<style>body { margin: 40px; max-width: 360px; font-family: var(--font-sans); }
ul { margin: 0 0 16px; padding-left: 1.625em; } ${css}</style></head><body>
${[13, 14, 16]
  .flatMap((size) =>
    [1.25, 1.5, 1.75, 2].map(
      (lh) => `<div class="hw-prose" style="font-size:${size}px;line-height:${lh}"><ul>
<li class="task-list-item"><input type="checkbox" checked disabled> A done item that wraps onto a second line in this column</li>
<li class="task-list-item"><input type="checkbox" checked disabled data-readonly> A read-only done step, the tick alone</li>
<li class="task-list-item"><p><input type="checkbox" checked disabled> A loose item</p></li></ul></div>`,
    ),
  )
  .join("\n")}
</body></html>`;

// The prose task box under a zoom, with --hw-zoom set beside it.
const zoomedTasks = tasks(`body > .hw-prose { zoom: ${ZOOM}; --hw-zoom: ${ZOOM} }`);

const OLD_CHECK = `.hw-prose li.task-list-item input[type="checkbox"] { top: 0.375em; transform: none; }`;
const ZOOMED_TASKS = file("zoomed-tasks.html", zoomedTasks);
const TASKS = file("tasks.html", tasks(""));
const OLD_TASKS = file("old-tasks.html", tasks(OLD_CHECK));
// The read-only tick masked with the box's own path, the rule it replaced.
const BOX_TICK = file(
  "box-tick.html",
  tasks(".hw-prose li.task-list-item input[data-readonly]:checked { mask-image: var(--_hw-tick) }"),
);

test.each([2, 4])(
  "the prose task checkbox sits within 0.25 px at %dx, and a loose item draws no marker",
  async (scale) => {
    const rs = await all(TASKS, scale);
    expect(rs.filter((r) => r.kind === "element").length).toBe(48);
    expect(rs.filter((r) => r.kind === "before")).toEqual([]);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);

// The read-only tick is left out: under a zoom Chrome draws its mask larger than the box (43 rows
// of ink against 40 at 4x), 0.4 to 0.5 px off.
test(
  "the prose task box sits within 0.25 px under a zoom of 0.96897 with --hw-zoom",
  async () => {
    const rs = (await all(ZOOMED_TASKS, 2)).filter((r) => !r.label.includes("read-only"));
    expect(rs.length).toBe(24);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);

test(
  "the old fixed checkbox top fails",
  async () => {
    expect((await all(OLD_TASKS, 2)).some(failing)).toBe(true);
  },
  limit(60_000),
);

test(
  "the read-only tick on the box's own path fails",
  async () => {
    const rs = await measureMarkers(browser, BOX_TICK, { scale: 2 });
    expect(rs.filter((r) => r.label.includes("read-only")).filter(failing)).toHaveLength(12);
  },
  limit(60_000),
);
