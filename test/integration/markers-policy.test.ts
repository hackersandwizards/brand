import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { describe, expect, test } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { rejection } from "@hackersandwizards/scaffolding/rejection";
import type { Refusal } from "../../scan/browser-csp";
import { hasMarkers } from "../../scan/marker-page";
import type { Reading } from "../../scan/marker-readings";
import { measureMarkers } from "../../scan/markers";
import { serve, toUrl } from "../../scan/site";
import { NEW, brand, browser, dir, file } from "./markers-fixtures";

const STRICT = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'";

// brand-markers renders under the consumer's policy too, and reports what it refuses.
test(
  "a policy refusing data: images is red on a page's data: icon, green with img-src data:",
  async () => {
    const url = file(
      "csp.html",
      `<!doctype html><link rel="stylesheet" href="${brand("elements/elements.css")}"><p class="hw-form-error">Wählt ein Format.</p>`,
    );
    const policy = STRICT;
    const refused: Refusal[] = [];
    await hasMarkers(browser, url, { csp: policy, refused });
    expect(refused).toEqual([
      { page: url, element: "p.hw-form-error::before", source: "data", directive: "img-src" },
    ]);
    refused.length = 0;
    await hasMarkers(browser, url, { csp: `${policy} data:`, refused });
    expect(refused).toEqual([]);
  },
  limit(30_000),
);

// The run reads its own screenshots inside the page, which a policy refusing data: images must not
// stop or see.
test(
  "markers measure the same under a policy refusing data: images",
  async () => {
    const csp = STRICT;
    const refused: Refusal[] = [];
    const plain = await measureMarkers(browser, NEW, { scale: 2 });
    const under = await measureMarkers(browser, NEW, { scale: 2, csp, refused });
    const identity = ({ offset: _offset, indent: _indent, ...reading }: Reading) => reading;
    expect(under.map(identity)).toEqual(plain.map(identity));
    const coordinates = (rs: Reading[]) => rs.flatMap(({ offset, indent }) => [offset, indent]);
    const actual = coordinates(under);
    const expected = coordinates(plain);
    const finite = (n: number | null): n is number => Number.isFinite(n);
    expect(actual.map(finite)).toEqual(expected.map(finite));
    expect(actual.filter((n) => !finite(n))).toEqual(expected.filter((n) => !finite(n)));
    // Two runs without a policy differ by about 1e-4 px; brand-markers reports two decimals.
    const expectedFinite = expected.filter(finite);
    const drift = actual
      .filter(finite)
      .map((n, i) =>
        Math.abs(n - defined(expectedFinite[i], `expected finite marker offset ${i}`)),
      );
    expect(Math.max(...drift)).toBeLessThan(0.01);
    expect(refused).toEqual([]);
  },
  limit(60_000),
);

// A policy the page carries itself, as a <meta> or its server's header under --base, is read
// without "csp"; a refusal inside an iframe counts too.
test(
  "a page's own policy and an iframe's refusals are reported",
  async () => {
    const meta = file(
      "csp-meta.html",
      `<!doctype html><meta http-equiv="Content-Security-Policy" content="img-src 'self'"><link rel="stylesheet" href="${brand("elements/elements.css")}"><p class="hw-form-error">Wählt ein Format.</p>`,
    );
    const framed = file("csp-frame.html", `<!doctype html><iframe src="${meta}"></iframe>`);
    for (const url of [meta, framed]) {
      const refused: Refusal[] = [];
      await hasMarkers(browser, url, { refused });
      expect(refused).toEqual([
        { page: url, element: "p.hw-form-error::before", source: "data", directive: "img-src" },
      ]);
    }
  },
  limit(30_000),
);

// A host sending different policies by path: "csp" as globs over the page's path, each document,
// an iframe's too, under the policy of its own path.
describe("a policy per path", () => {
  const OPEN = `${STRICT} data:`;
  const form = (name: string) =>
    file(
      name,
      `<!doctype html><link rel="stylesheet" href="${brand("elements/elements.css")}"><p class="hw-form-error">Wählt ein Format.</p>`,
    );
  const refusedOn = async (url: string, csp: Record<string, string>) => {
    const refused: Refusal[] = [];
    await hasMarkers(browser, url, { csp, refused });
    return refused.map((r) => `${r.element} ${r.directive}`);
  };
  const ICON = "p.hw-form-error::before img-src";

  test(
    "each page is rendered under the policy its path matches",
    async () => {
      const csp = { "**/path-strict.html": STRICT, "**/path-open.html": OPEN };
      expect(await refusedOn(form("path-strict.html"), csp)).toEqual([ICON]);
      expect(await refusedOn(form("path-open.html"), csp)).toEqual([]);
    },
    limit(30_000),
  );

  test(
    "the first listed glob matching a path decides",
    async () => {
      const url = form("path-both.html");
      expect(await refusedOn(url, { "**/path-both.html": OPEN, "**": STRICT })).toEqual([]);
      expect(await refusedOn(url, { "**/path-both.html": STRICT, "**": OPEN })).toEqual([ICON]);
    },
    limit(30_000),
  );

  test(
    "an iframe takes the policy of its own path",
    async () => {
      const framed = form("path-framed.html");
      const url = file("path-outer.html", `<!doctype html><iframe src="${framed}"></iframe>`);
      const csp = { "**/path-outer.html": OPEN, "**/path-framed.html": STRICT };
      expect(await refusedOn(url, csp)).toEqual([ICON]);
      expect(
        await refusedOn(url, { "**/path-outer.html": STRICT, "**/path-framed.html": OPEN }),
      ).toEqual([]);
    },
    limit(30_000),
  );

  test(
    "a page no glob matches throws, naming its path",
    async () => {
      expect(
        await rejection(refusedOn(form("path-none.html"), { "**/elsewhere.html": STRICT })),
      ).toMatch(/"csp": no glob matches .*path-none\.html/);
    },
    limit(30_000),
  );

  test(
    "a frame of the page's own origin no glob matches throws, another origin's does not",
    async () => {
      const framed = form("path-unlisted.html");
      const csp = { "**/path-own.html": OPEN };
      const own = file("path-own.html", `<!doctype html><iframe src="${framed}"></iframe>`);
      expect(await rejection(refusedOn(own, csp))).toMatch(/no glob matches .*path-unlisted\.html/);
      file("path-bare.html", "<!doctype html><p>A frame</p>");
      const server = serve(dir);
      try {
        const away = file(
          "path-away.html",
          `<!doctype html><iframe src="${new URL("path-bare.html", server.url).href}"></iframe>`,
        );
        expect(await refusedOn(away, { "**/path-away.html": `${OPEN}; frame-src *` })).toEqual([]);
      } finally {
        await server.stop(true);
      }
    },
    limit(30_000),
  );

  test.each([[{}], [{ "**": "" }], [{ "**": 1 }], [{ "**": "a\nb" }], [["a"]], [""]])(
    "a malformed value throws: %j",
    async (csp) => {
      expect(await rejection(hasMarkers(browser, NEW, { csp: csp as unknown as string }))).toMatch(
        /"csp"/,
      );
    },
    limit(30_000),
  );
});

test("a page whose stylesheet does not load throws rather than measuring the unstyled page", async () => {
  const site = mkdtempSync(join(tmpdir(), "brand-site-"));
  const ok = pathToFileURL(join(site, "a.css")).href;
  writeFileSync(join(site, "a.css"), "li { list-style: none; }");
  writeFileSync(join(site, "file.html"), `<link rel="stylesheet" href="${ok}"><ul><li>x</li></ul>`);
  writeFileSync(
    join(site, "gone.html"),
    `<link rel="stylesheet" href="/b.css"><ul><li>x</li></ul>`,
  );
  const server = serve(site);
  try {
    // The control: the same file:// link loads when the page is opened as a file.
    expect(await measureMarkers(browser, toUrl(join(site, "file.html")))).toEqual([]);
    for (const p of ["/file.html", "/gone.html"])
      expect(await rejection(measureMarkers(browser, toUrl(p, server.url)))).toMatch(
        /stylesheet not loaded: .+\. Fix the stylesheet URL or serve the stylesheet at that URL so the check can measure the styled page\./,
      );
  } finally {
    await server.stop(true);
    rmSync(site, { recursive: true, force: true });
  }
});
