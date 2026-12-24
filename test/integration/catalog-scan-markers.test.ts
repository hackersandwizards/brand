import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { dir, forkPages, markerReadings, plain, run, write } from "./catalog-scan-fixtures";

const markerOff = (out: string) => markerReadings(out).filter((r) => !(Math.abs(r.offset) <= 0.25));
const liftedPages = (out: string) => forkPages(markerOff(out));

test(
  "brand-markers: the home alone misses a story's lifted list, --catalog reads it",
  () => {
    rmSync(join(dir, "brand-elements.json"), { force: true });
    const home = run("markers.ts", ["--scale", "2", "--json", "site/catalog/index.html"]);
    expect([home.code, markerOff(home.out)]).toEqual([0, []]);
    const all = run("markers.ts", [
      "--scale",
      "2",
      "--catalog",
      "site/catalog",
      "--json",
      "site/catalog/index.html",
    ]);
    expect(all.code).toBe(1);
    const pages = liftedPages(all.out);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("/stories/Lists/Lifted/default/index.html");
  },
  limit(60_000),
);

// Without --catalog, the catalog brand-elements.json names, on its site where it has one.
test.each([
  {
    kind: "files",
    config: { catalog: "site/catalog" },
    expected: /^file:.*\/stories\/Lists\/Lifted\/default\/index\.html$/,
  },
  {
    kind: "site",
    config: { site: "site", catalog: "site/catalog" },
    expected: /^http:\/\/[^/]+\/catalog\/stories\/Lists\/Lifted\/default\/$/,
  },
])(
  "brand-markers: reads the configured catalog as $kind",
  ({ config, expected }) => {
    write("brand-elements.json", JSON.stringify(config));
    const listed = run("markers.ts", ["--scale", "2", "--json"]);
    expect(listed.code).toBe(1);
    expect(liftedPages(listed.out)).toEqual([expect.stringMatching(expected)]);
  },
  limit(60_000),
);

test(
  "brand-markers: an empty --catalog is a usage error",
  () => {
    rmSync(join(dir, "brand-elements.json"), { force: true });
    expect(run("markers.ts", ["--catalog", "empty/catalog"]).code).toBe(2);
  },
  limit(60_000),
);

test(
  "brand-markers: an empty configured catalog is a usage error with an explicit page",
  () => {
    write("brand-elements.json", JSON.stringify({ catalog: "empty/catalog" }));
    expect(run("markers.ts", ["site/catalog/index.html"]).code).toBe(2);
  },
  limit(60_000),
);
const lifted = /\/stories\/Lists\/Lifted\/default\/(index\.html)?$/;
const markerRun = (config: object, args: string[] = []) => {
  write("brand-elements.json", JSON.stringify(config));
  return run("markers.ts", ["--scale", "2", "--json", ...args]);
};

test.each([
  {
    kind: "files",
    config: { pages: ["site/catalog/stories/Lists/Lifted/default/index.html", plain] },
    expected: lifted,
  },
  {
    kind: "site",
    config: { site: "site", pages: ["/catalog/stories/Lists/Lifted/default/"] },
    expected: /^http:\/\/[^/]+\/catalog\/stories\//,
  },
])(
  "brand-markers: scans configured pages on $kind without arguments",
  ({ config, expected }) => {
    const result = markerRun(config);
    expect(result.code).toBe(1);
    expect(forkPages(markerReadings(result.out))).toEqual([expect.stringMatching(expected)]);
  },
  limit(60_000),
);

test(
  "brand-markers: fails when configured pages have no marker",
  () => {
    const none = markerRun({ pages: [plain] });
    expect(none.code).toBe(1);
    expect(none.err.trim()).toBe(
      'brand-markers: no marker on any page of brand-elements.json "pages", so the check measures nothing. Name a page that renders a list marker in "pages" or as a command argument.',
    );
  },
  limit(60_000),
);

test(
  "brand-markers: names an unserved page and still measures the configured catalog",
  () => {
    // A site path with no site to serve it is left out, named, rather than opened as a file.
    const unserved = markerRun({ pages: ["/design-system/", plain], catalog: "site/catalog" });
    expect(unserved.err.trim()).toBe(
      'brand-markers: /design-system/: the check cannot measure this site path without a server. Set "site" in brand-elements.json, pass --site with the built folder, or pass --base with the server URL.',
    );
    expect(forkPages(markerReadings(unserved.out))).toEqual([expect.stringMatching(lifted)]);
  },
  limit(60_000),
);

test(
  "brand-markers: --catalog scans its folder as files when the config names a site",
  () => {
    const flagged = markerRun({ site: "site", pages: [] }, ["--catalog", "site/catalog"]);
    expect(forkPages(markerReadings(flagged.out))).toEqual([
      expect.stringMatching(/^file:.*\/Lifted\/default\/index\.html$/),
    ]);
  },
  limit(60_000),
);

test(
  "brand-markers: an explicit page replaces the configured page",
  () => {
    const named = markerRun({ site: "site", pages: ["/catalog/stories/Lists/Lifted/default/"] }, [
      "site/catalog/index.html",
    ]);
    const pages = forkPages(markerReadings(named.out));
    expect(named.code).toBe(0);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("index.html");
    rmSync(join(dir, "brand-elements.json"));
  },
  limit(60_000),
);
