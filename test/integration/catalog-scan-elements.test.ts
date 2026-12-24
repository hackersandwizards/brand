import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { z } from "astro/zod";
import { rmSync } from "node:fs";
import { join } from "node:path";
import {
  dir,
  forkPages,
  html,
  markerReadings,
  plain,
  renderedPage,
  run,
  write,
} from "./catalog-scan-fixtures";

const elementsReport = z.object({ rendered: z.array(renderedPage), empty: z.array(z.string()) });
const elements = (config: object, args: string[] = []) => {
  write("brand-elements.json", JSON.stringify(config));
  const r = run("elements.ts", ["--json", ...args]);
  return {
    ...r,
    get json() {
      return elementsReport.parse(JSON.parse(r.out));
    },
  };
};

test(
  "brand-elements: the home alone misses a story's fork, the catalog key finds it",
  () => {
    const home = elements({ pages: ["site/catalog/index.html"] });
    expect([home.code, home.json.rendered.length]).toEqual([0, 0]);
    const all = elements({ pages: ["site/catalog/index.html"], catalog: "site/catalog" });
    expect(all.code).toBe(1);
    expect(all.json.rendered.length).toBeGreaterThan(0);
    // A story without a shared element is no empty page: most stories show none.
    expect(all.json.empty).toEqual([]);
    expect(forkPages(all.json.rendered)).toEqual([
      "site/catalog/stories/Cards/Fork/default/index.html",
    ]);
  },
  limit(60_000),
);

test(
  "brand-elements: on a served site a story is a path below the catalog's, or below its at",
  () => {
    for (const catalog of ["site/catalog", { dir: "site/catalog", at: "/catalog/" }]) {
      const r = elements({ site: "site", pages: ["/catalog/"], catalog });
      expect(r.code).toBe(1);
      expect(forkPages(r.json.rendered)).toEqual(["/catalog/stories/Cards/Fork/default/"]);
    }
  },
  limit(60_000),
);

test(
  "brand-elements: a story the server does not answer fails rather than passing as empty",
  () => {
    const r = elements({
      site: "site",
      pages: [],
      catalog: { dir: "site/catalog", at: "/catlog/" },
    });
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(
      /http:\/\/127\.0\.0\.1:\d+\/catlog\/stories\/[^/]+\/[^/]+\/default\/: HTTP 404 prevented the check from opening the page\. Fix the route on the scan server or correct the URL in brand-elements\.json or the command arguments\./,
    );
  },
  limit(60_000),
);

// A consumer leaves out a story group another repository owns; its own stories stay measured.
test(
  "brand-elements and brand-markers: an exclude glob leaves its stories out, the rest stay",
  () => {
    const cut = elements({
      pages: [],
      catalog: { dir: "site/catalog", exclude: ["Cards/**"] },
    });
    expect(cut.json.rendered).toEqual([]);
    // Control: the glob of another group leaves the fork in.
    const kept = elements({ pages: [], catalog: { dir: "site/catalog", exclude: ["Text/**"] } });
    expect(forkPages(kept.json.rendered)).toEqual([
      "site/catalog/stories/Cards/Fork/default/index.html",
    ]);
    const markers = (exclude: string[]) => {
      write("brand-elements.json", JSON.stringify({ catalog: { dir: "site/catalog", exclude } }));
      const r = run("markers.ts", ["--scale", "2", "--json"]);
      return markerReadings(r.out).map((x) => x.page);
    };
    expect(markers(["Lists/**"]).filter((p) => p.includes("Lifted"))).toEqual([]);
    expect(markers([]).filter((p) => p.includes("Lifted")).length).toBeGreaterThan(0);
    rmSync(join(dir, "brand-elements.json"));
  },
  limit(60_000),
);

test("a catalog exclusion that matches no story gives the config repair", () => {
  const stale = elements({ pages: [], catalog: { dir: "site/catalog", exclude: ["Slides/**"] } });
  expect([stale.code, stale.err.trim()]).toEqual([
    2,
    'brand-elements: exclude "Slides/**" matches no story under site/catalog/stories, so it skips nothing. Remove or correct this glob in brand-elements.json "catalog.exclude" using paths relative to the stories folder.',
  ]);
  expect(elements({ pages: [], catalog: { dir: "site/catalog", exclude: "Cards/**" } }).code).toBe(
    2,
  );
});

test(
  "brand-elements describes the fix for a visible shared element with an override",
  () => {
    write(
      "brand-elements.json",
      JSON.stringify({ pages: ["site/catalog/stories/Cards/Fork/default/index.html"] }),
    );
    const result = run("elements.ts");
    expect(result.code).toBe(1);
    expect(result.err).toMatch(
      /border-top-left-radius 2px, brand 20px, so the rendered style differs from the reference\. Find the rule in the page CSS that changes border-top-left-radius and use the value rendered by the shared stylesheet\./,
    );
  },
  limit(60_000),
);

test(
  "brand-elements names the fix when the configured page contains no shared element",
  () => {
    write("brand-elements.json", JSON.stringify({ pages: [plain] }));
    const result = run("elements.ts");
    expect(result.code).toBe(1);
    const lines = result.err.trim().split("\n");
    expect(lines).toEqual([
      'brand-elements: no shared element on any page of brand-elements.json, so there is nothing to compare. Point "pages" or "catalog" at a build with a visible shared element.',
      `${plain}: no shared element found, so the check cannot compare its styles. Render a visible shared element on this page or replace it in brand-elements.json "pages".`,
    ]);
  },
  limit(60_000),
);

test(
  "brand-elements names the small radius for a nested brand corner",
  () => {
    const page = "site/nested-corner.html";
    write(page, html('<div class="hw-card"><div style="border-radius:20px 5px">Inner</div></div>'));
    write("brand-elements.json", JSON.stringify({ pages: [page] }));
    const result = run("elements.ts");
    expect(result.code).toBe(1);
    expect(result.err.trim()).toBe(
      `${page} corner div "Inner": border-radius draws the brand corner inside div.hw-card "Inner", breaking the outer-only corner rule. Use the small corner on the inner element with var(--hw-corner-sm, var(--radius-sm)) from elements/card.css.`,
    );
  },
  limit(60_000),
);
