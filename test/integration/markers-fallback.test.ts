import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { describe, expect, test } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rejection } from "@hackersandwizards/scaffolding/rejection";
import { ROOT } from "../../scripts/git";
import { failing, measureMarkers } from "../../scan/markers";
import { browser, show } from "./markers-fixtures";

// A line drawn in a fallback face reads that face's x-height, so a page whose web face is late or
// missing is opened again, then fails rather than measuring the fallback.
describe("a page drawn in a fallback face", () => {
  const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/generated/tokens.root.css"><link rel="stylesheet" href="/tokens/fonts.css">
<link rel="stylesheet" href="/tokens/marker.css">
<style>body { margin: 40px; max-width: 420px; font-family: var(--font-sans); } ul { margin: 0; padding: 0; }</style>
</head><body><ul class="hw-marker-list" style="font-size:16px;line-height:1.6"><li>Short item</li><li>Another item</li></ul></body></html>`;
  // Delay font responses and return 404s for the first missedLoads page loads, or return 404s
  // immediately on every load when delay is negative.
  const site = (delay: number, missedLoads = 0) => {
    let pageLoads = 0;
    return Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/") {
          pageLoads++;
          return new Response(html, { headers: { "content-type": "text/html" } });
        }
        if (path.endsWith(".woff2")) {
          if (delay < 0) return new Response("gone", { status: 404 });
          await Bun.sleep(delay);
          if (pageLoads <= missedLoads)
            return new Response("gone", { status: 404, headers: { "cache-control": "no-store" } });
        }
        const f = Bun.file(join(ROOT, path));
        return (await f.exists()) ? new Response(f) : new Response("gone", { status: 404 });
      },
    });
  };
  const measure = async (delay: number, missedLoads?: number) => {
    const server = site(delay, missedLoads);
    try {
      return await measureMarkers(browser, server.url.href, { scale: 2 });
    } finally {
      await server.stop(true);
    }
  };
  const MISSED =
    /page drawn in fallback font .+, so the check cannot measure markers against Inter Variable\. Check the @font-face src for Inter Variable and preload its font file if it arrives after the first paint\./;

  test(
    "a face that never arrives fails with the fallback named",
    async () => {
      expect(await rejection(measure(-1))).toMatch(MISSED);
    },
    limit(60_000),
  );

  test(
    "a face unavailable on the first load measures after it arrives on retry",
    async () => {
      const rs = await measure(400, 1);
      expect(rs.length).toBe(2);
      expect(show(rs.filter(failing))).toEqual([]);
    },
    limit(60_000),
  );

  // One page left in a fallback fails the run without hiding the others: the page that loads its
  // face is still measured and reported.
  test(
    "brand-markers reports a page left in a fallback and measures the rest",
    async () => {
      const [gone, served] = [site(-1), site(0)];
      try {
        const run = Bun.spawn(
          ["bun", join(ROOT, "scan/markers.ts"), "--scale", "2", gone.url.href, served.url.href],
          { cwd: tmpdir(), stdout: "pipe", stderr: "pipe" },
        );
        const [code, out, err] = await Promise.all([
          run.exited,
          new Response(run.stdout).text(),
          new Response(run.stderr).text(),
        ]);
        expect(code).toBe(1);
        expect(err).toContain(`${gone.url.href}: page drawn in fallback font`);
        expect(err).toMatch(MISSED);
        expect(err).not.toContain(served.url.href);
        expect(out).toContain("brand-markers: 4 readings on 2 pages, 0 off");
      } finally {
        await gone.stop(true);
        await served.stop(true);
      }
    },
    limit(60_000),
  );

  // A policy refusing the font is the cause of the fallback, so the run names the refusal too.
  test(
    "a page left in a fallback by its policy reports the refused font",
    async () => {
      const served = site(0);
      const cwd = mkdtempSync(join(tmpdir(), "brand-markers-csp-"));
      try {
        writeFileSync(join(cwd, "brand-elements.json"), JSON.stringify({ csp: "font-src 'none'" }));
        const run = Bun.spawn(
          ["bun", join(ROOT, "scan/markers.ts"), "--scale", "2", served.url.href],
          {
            cwd,
            stdout: "pipe",
            stderr: "pipe",
          },
        );
        const [code, err] = await Promise.all([run.exited, new Response(run.stderr).text()]);
        expect(code).toBe(1);
        expect(err).toContain(`${served.url.href}: page drawn in fallback font`);
        expect(err).toMatch(MISSED);
        expect(err).toMatch(/refuses \S+\.woff2 \(font-src\)/);
      } finally {
        await served.stop(true);
        rmSync(cwd, { recursive: true, force: true });
      }
    },
    limit(60_000),
  );

  test(
    "the same page served at once reads 0 off",
    async () => {
      const rs = await measure(0);
      expect(rs.length).toBe(2);
      expect(show(rs.filter(failing))).toEqual([]);
    },
    limit(60_000),
  );
});
