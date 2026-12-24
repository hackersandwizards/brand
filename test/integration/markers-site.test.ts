import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT } from "../../scripts/git";
import { listedSite } from "../../scan/elements-config";
import { catalogPages, siteFile, serve, toUrl } from "../../scan/site";
import { file } from "./markers-fixtures";

test("a leading-slash argument is on a server when supplied and names a file otherwise", () => {
  const site = new URL("http://127.0.0.1:1");
  expect(toUrl("/catalog/", site)).toBe(`${site.origin}/catalog/`);
  expect(toUrl("/catalog/").startsWith("file://")).toBe(true);
});

describe("a served built folder", () => {
  const base = mkdtempSync(join(tmpdir(), "brand-site-"));
  const site = join(base, "site");
  let server: ReturnType<typeof serve>;

  beforeAll(() => {
    mkdirSync(join(site, "catalog"), { recursive: true });
    writeFileSync(join(site, "catalog/index.html"), "<p>catalog</p>");
    writeFileSync(join(base, "outside.txt"), "outside");
    symlinkSync("catalog/index.html", join(site, "inside.html"));
    symlinkSync("../outside.txt", join(site, "outside.html"));
    server = serve(site);
  });

  afterAll(async () => {
    await server?.stop(true);
    rmSync(base, { recursive: true, force: true });
  });

  test("directories serve their index and redirect to the trailing slash", async () => {
    expect(await (await fetch(toUrl("/catalog/", server.url))).text()).toBe("<p>catalog</p>");
    // A folder without its slash redirects, so its relative links resolve as on Pages.
    const moved = await fetch(new URL("/catalog", server.url), { redirect: "manual" });
    expect([moved.status, moved.headers.get("location")]).toEqual([301, "/catalog/"]);
  });

  test("serves symlinks whose targets stay inside the root", async () => {
    const response = await fetch(new URL("/inside.html", server.url));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<p>catalog</p>");
  });

  test("rejects symlinks whose targets leave the root", async () => {
    expect((await fetch(new URL("/outside.html", server.url))).status).toBe(404);
  });

  test("the server rejects a malformed escape", async () => {
    expect((await fetch(`${server.url.origin}/100%.html`)).status).toBe(404);
  });

  test("the resolver rejects decoded parent segments that leave the root", () => {
    expect(siteFile(site, "/catalog/")?.path).toBe(join(site, "catalog/index.html"));
    expect(siteFile(site, "/%2e%2e/outside.txt")?.path).toBeUndefined();
  });
});

describe("a site built for a base path", () => {
  const site = mkdtempSync(join(tmpdir(), "brand-site-"));

  beforeAll(() => {
    mkdirSync(join(site, "_astro"));
    mkdirSync(join(site, "catalog/stories/A/b/default"), { recursive: true });
    writeFileSync(join(site, "_astro/a.css"), "li { list-style: none; }");
    writeFileSync(join(site, "index.html"), `<link rel="stylesheet" href="/mail/_astro/a.css">`);
    writeFileSync(join(site, "catalog/stories/A/b/default/index.html"), "<p>story</p>");
  });

  afterAll(() => rmSync(site, { recursive: true, force: true }));

  describe("the /mail/ mount", () => {
    let server: ReturnType<typeof serve>;
    beforeAll(() => {
      server = serve(site, "/mail/");
    });
    afterAll(async () => {
      await server?.stop(true);
    });

    test("the mounted page and its stylesheet load", async () => {
      expect((await fetch(new URL("/mail/_astro/a.css", server.url))).status).toBe(200);
      expect(await (await fetch(new URL("/mail/", server.url))).text()).toContain(
        "/mail/_astro/a.css",
      );
    });

    test("the mount redirects to its trailing slash", async () => {
      const moved = await fetch(new URL("/mail", server.url), { redirect: "manual" });
      expect([moved.status, moved.headers.get("location")]).toEqual([301, "/mail/"]);
    });

    test.each(["/_astro/a.css", "/blog/_astro/a.css"])(
      "a mount hides %s outside its prefix",
      async (path) => {
        expect((await fetch(new URL(path, server.url))).status).toBe(404);
      },
    );
  });

  // The control: served at its root, the base path's stylesheet is missing.
  test("the base path's stylesheet is missing when the site is served at root", async () => {
    const atRoot = serve(site);
    try {
      expect((await fetch(new URL("/mail/_astro/a.css", atRoot.url))).status).toBe(404);
    } finally {
      await atRoot.stop(true);
    }
  });

  test.each(["/mein blog/", "/mein%20blog/"])(
    "the mount %s serves the encoded stylesheet path",
    async (at) => {
      const server = serve(site, at);
      try {
        expect((await fetch(new URL("/mein%20blog/_astro/a.css", server.url))).status).toBe(200);
      } finally {
        await server.stop(true);
      }
    },
  );

  test.each([
    ["/mail/", "/mail/"],
    ["a///b", "/a/b/"],
  ])("a mounted catalog names stories under %s as %s", (at, prefix) => {
    const listed = listedSite({ dir: site, at });
    expect(catalogPages({ dir: join(site, "catalog") }, listed)).toEqual([
      `${prefix}catalog/stories/A/b/default/`,
    ]);
  });

  test("a directly supplied mount can name a base path without slashes", () => {
    expect(catalogPages({ dir: join(site, "catalog") }, { dir: site, at: "mail" })).toEqual([
      "/mail/catalog/stories/A/b/default/",
    ]);
  });
});

// A named page whose only markers sit inside a [data-hw-exception] brand-elements.json declares
// shows its marks, declared as its own: both empty-page guards count them as found. The controls: a
// page without any marker fails, and so does a page whose exception name is not declared.
describe("a page whose markers are all declared exceptions", () => {
  const own = file(
    "only-exception.html",
    `<!doctype html><ol class="track" data-hw-exception="track" style="list-style:none"><li><span style="width:8px;height:8px;display:inline-block;background:teal"></span> Stop</li></ol>`,
  );
  const none = file("no-marker.html", `<!doctype html><p>No list here</p>`);
  // brand-markers at 2x in a folder holding `config` as brand-elements.json.
  const cli = (args: string[], config: object) => {
    const cwd = mkdtempSync(join(tmpdir(), "brand-markers-cli-"));
    try {
      writeFileSync(join(cwd, "brand-elements.json"), JSON.stringify(config));
      const run = Bun.spawnSync(["bun", join(ROOT, "scan/markers.ts"), "--scale", "2", ...args], {
        cwd,
      });
      return { code: run.exitCode, err: run.stderr.toString(), out: run.stdout.toString() };
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  };
  const declared = { exceptions: { track: "The system's own timeline." } };

  // Under an undeclared name the timeline's square is measured as a list marker, and it is off.
  const measured = `${own} li "xxxxHHHH Stop" (element, 2x): `;

  test(
    "passes when named on the command line; no marker fails, an undeclared name is measured",
    () => {
      expect(cli([own], declared).code).toBe(0);
      const empty = cli([none], declared);
      expect([empty.code, empty.err]).toEqual([
        1,
        `${none}: no marker found, so the check cannot measure alignment. Pass a page that renders a list marker or render a list with .hw-marker-list from marker.css on this page.\n`,
      ]);
      const undeclared = cli([own], {});
      expect(undeclared.code).toBe(1);
      expect(undeclared.err).toContain(measured);
    },
    limit(60_000),
  );

  test(
    "names the stylesheet rule that aligns the measured marker",
    () => {
      const undeclared = cli([own], {});
      expect(undeclared.code).toBe(1);
      expect(undeclared.err).toMatch(
        /px off(?:, first line -?[\d.]+ px in)?\. Use \.hw-marker-list on the list or a single \.hw-marker in a baseline-aligned row from marker\.css\./,
      );
    },
    limit(60_000),
  );

  // The declared timeline's square is measured too, and its off reading is printed apart without
  // failing the run; the summary counts it.
  test(
    "measures a declared exception's markers and reports them apart without failing",
    () => {
      const run = cli([own], declared);
      expect(run.code).toBe(0);
      expect(run.out).toMatch(
        new RegExp(
          `declared exception "track": ${own.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} li "xxxxHHHH Stop" \\(element, 2x\\): -?[\\d.]+ px off`,
        ),
      );
      expect(run.out).toMatch(/2 inside declared exceptions, 2 off/);
      expect(run.err).not.toContain(measured);
    },
    limit(60_000),
  );

  test(
    'passes when listed in brand-elements.json "pages"; no marker fails, an undeclared name is measured',
    () => {
      expect(cli([], { ...declared, pages: [own] }).code).toBe(0);
      const empty = cli([], { ...declared, pages: [none] });
      expect(empty.code).toBe(1);
      expect(empty.err.trim()).toBe(
        'brand-markers: no marker on any page of brand-elements.json "pages", so the check measures nothing. Name a page that renders a list marker in "pages" or as a command argument.',
      );
      const undeclared = cli([], { pages: [own] });
      expect(undeclared.code).toBe(1);
      expect(undeclared.err).toContain(measured);
    },
    limit(60_000),
  );

  // A catalog alone, its stories showing no marker, measures nothing: it fails as named pages do.
  test(
    "a catalog whose stories show no marker fails",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "brand-markers-catalog-"));
      try {
        mkdirSync(join(dir, "stories/Parts/plain/default"), { recursive: true });
        writeFileSync(
          join(dir, "stories/Parts/plain/default/index.html"),
          `<!doctype html><p>No list here</p>`,
        );
        const run = cli([], { catalog: dir });
        expect(run.code).toBe(1);
        expect(run.err.trim()).toBe(
          'brand-markers: no marker on any page of brand-elements.json "pages" or its catalog, so the check measures nothing. Name a page that renders a list marker in "pages" or as a command argument.',
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    limit(60_000),
  );
});
