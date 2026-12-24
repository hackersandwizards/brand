import { afterAll } from "vitest";
import { z } from "astro/zod";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fontFaceRules } from "../../generated/font-faces";
import own from "../../package.json";
import { elementCss } from "../../scan/element-rules";
import { ROOT } from "../../scripts/git";

// A built catalog as scaffolding writes it: a home that frames its stories, and one folder per
// story state under stories/. The planted fork (corner 2px, padding 3px) and the lifted list (7px)
// sit in story pages only, so a run over the home alone reads neither.
const css = ["generated/tokens.root.css", "tokens/marker.css"]
  .map((f) => readFileSync(join(ROOT, f), "utf8"))
  // marker.css uses Inter's baseline. The same fixture opens from disk and over HTTP.
  .concat(
    fontFaceRules(
      (file) =>
        `data:font/woff2;base64,${readFileSync(join(ROOT, "tokens/fonts", file), "base64")}`,
    ),
    elementCss(),
  )
  .join("\n");
export const html = (body: string, style = "") =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${css}
body { font-family: var(--font-sans); font-size: 16px; } ${style}</style></head><body>${body}</body></html>`;
const list = (lift: number) =>
  `<ul class="hw-marker-list"><li><span style="position:relative;top:${lift}px">One</span></li><li>Two</li></ul>`;
export const dir = mkdtempSync(join(tmpdir(), "brand-catalog-scan-"));
export const write = (path: string, body: string) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), body);
};
const STORIES = {
  "Cards/Fork/default": html(
    `<div class="hw-card">Forked</div>`,
    ".hw-card { border-radius: 2px !important; padding: 3px !important }",
  ),
  "Text/Plain/default": html("<p>No element here.</p>"),
  "Lists/Lifted/default": html(list(-7)),
};
write(
  "site/catalog/index.html",
  html(
    `<div data-hw-tile="card" data-hw-version="${own.version}"><div class="hw-card">${list(0)}</div></div>` +
      Object.keys(STORIES)
        .map((s) => `<iframe src="stories/${s}/index.html"></iframe>`)
        .join(""),
  ),
);
for (const [s, body] of Object.entries(STORIES))
  write(`site/catalog/stories/${s}/index.html`, body);
write("empty/catalog/index.html", html("<p>No stories.</p>"));
// A catalog that is not the site's home leaves forwarding pages under its old path: no story.
write(
  "empty/catalog/stories/Cards/Fork/default/index.html",
  '<meta http-equiv="refresh" content="0; url=/stories/Cards/Fork/default/">',
);
// brand-elements reads its source half from a Git checkout.
Bun.spawnSync(["git", "init", "-q"], { cwd: dir });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

export const run = (script: string, args: string[] = []) => {
  const r = Bun.spawnSync(["bun", join(ROOT, "scan", script), ...args], { cwd: dir });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
};
export const renderedPage = z.object({ page: z.string() });
const markerReading = renderedPage.extend({ offset: z.number() });
export const forkPages = (rendered: { page: string }[]) => [
  ...new Set(rendered.map((f) => f.page)),
];
export const markerReadings = (out: string) => z.array(markerReading).parse(JSON.parse(out));

// A consumer names its pages once, in brand-elements.json: brand-markers measures those showing a
// marker where no page is named on its command line, on the config's "site" with or without a
// catalog. A page named on the command line still fails without a marker, and replaces the list.
export const plain = "site/catalog/stories/Text/Plain/default/index.html";
