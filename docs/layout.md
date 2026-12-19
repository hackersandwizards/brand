# Repository layout

Where each part of this repository lives. What a consumer imports: [exports.md](exports.md).

- `tokens/`, `logos/`, `expert/`, `elements/`: the brand files, each listed in `manifest.json`
  with its sha256. `elements/` holds the shared elements every system renders, one plain-CSS
  file each with the four scales in `scales.css`, and the framework-free scripts the elements need
  (`behaviour.ts`, with `copy.ts` for a copy-only page and `carousel.ts` for carousel-only wiring,
  `form.ts`, `code.ts`, `list-filter-browser.ts` (with the shared list-filter protocol in
  `list-filter-state.ts` and the compatibility exports in `list-filter.ts`), `table.ts`). The
  behaviour modules `command.ts`, `list-navigation.ts`, `motion-preference.ts`, `popover.ts`, `tree.ts` and `usage-hold.ts` are
  internal implementation files. This repo owns every one of them: no other repo is a source.
- `press/`: the press kit's photos, the founders' portraits and their photo together, as the
  website's press page publishes them, with `press.json` naming what each shows and the credit.
  In `manifest.json`. The press kit's texts stay with their owners: the bios in the website's
  `src/data/profiles.ts` and os `src/content/documents/people/`, the company description in the website's copy.
- `verbal/verbal.json`: the verbal identity (name, claim, home headline, the words it retires), exported as
  `./verbal.json` and in `manifest.json`; the hub sync copies it into the voice skill. `verbal/imprint.json`:
  the GmbH's imprint, exported as `./imprint.json`, which the mail signature template writes out.
- Client marks are not brand's: `@hackersandwizards/testimonials` holds every company mark, with
  `surface` deciding which a surface may show. Brand draws marks only in the channel banners,
  reading them from that devDependency's `marks/`; `render.py` stops on a file no `allowed` entry names.
- `applications/<family>/`: the files made from the brand for one use each, outside the package but
  for the commands, prompts and template of `linkedin-visuals/`, `slide-visuals/` and `mail-signature/`:
  device and call backgrounds, channel banners, LinkedIn post images, avatars, GitHub social previews, booth banners,
  gradients, merch print files, device stickers, mail signatures, slide sketches. Where a script builds a family it sits beside the files and writes
  there: `backgrounds/generate.ts` (Chrome helper `backgrounds/render.ts`), `booth/generate.ts`, `avatars/generate.ts`, `social-previews/generate.ts` (reads `gh`),
  `merch/w1.ts` (shirt, hoodie, stickers), `device-stickers/devices.ts`, `channel-banners/render.py` (`uv run`). `linkedin-visuals/` ships as
  three commands: `brand-linkedin-frame` (`frame.ts`) and `brand-linkedin-terminal` (`terminal.ts`)
  write a post's image to the path the caller names, `brand-linkedin-sketch-prompt` prints
  `sketch-prompt.txt`, the generated sketch's prompt, and each `sketch-example-<name>.txt`, a filled
  prompt beside the post image it produced. `slide-visuals/` ships `brand-slide-sketch-prompt`
  (`sketch-prompt.ts`), which prints `sketch-prompt.txt`, the prompt for a sketch beside a concept
  slide's cards, and its worked example. `mail-signature/` holds one template with placeholders
  (`template.html`, `template.txt`), filled by `fill.ts` and shipped as the `brand-mail-signature`
  command (`cli.ts`); no person's signature lives here, since each carries personal data: os renders those from
  its people records. Every
  channel banner lives in `applications/channel-banners/`, the ones with client logos included.

- `generated/`: token formats built from `tokens/tokens.css`, the data formats with `expert/expert.css`'s type steps too (`:root` CSS with the colours again for a light island inside night, JSON, TS, Python, the slide pointer `cursor.svg`), `copy.js`, `elements/copy.ts` bundled from `scripts/copy-entry.ts`, the Shiki theme of its code palette (`code-theme.json`),
  the faces of `tokens/fonts.css` (`fonts.json`), its rules as `fontFaceRules(base)` for a
  surface serving the font files from its own path, with `preloadFiles`, the files to preload (`font-faces.ts`), and the `@font-face` rules of `tokens/print.css`
  with the fallback faces of `tokens/fonts.css` (`static-fonts.css`), those fallback faces alone, which `print.css` imports (`fallback-faces.css`), and the flat builds `elements.css` and `document.css`, the two sources
  with every `@import` inlined (exports `./elements.flat.css`, `./document.flat.css`).
- `scan/`: the checks a consumer runs in its own `bun run check` (`brand-markers` by hand, outside it), each over its own working tree;
  nothing here reads a consumer. `colours.ts` (`brand-colours`: colours, radii, shadows, fonts),
  exceptions in the consumer's `brand-colours.json`. `copies.ts` (`brand-copies`) fails on a copy of
  a brand file, exceptions in the consumer's `brand-copies.json`. The paths every scan skips are
  `EXCEPTIONS` in `tree.ts`, each printed when applied and listed in `docs/checks.md`. `allowlist.ts` reads and writes the colour, copy and component
  allowlists and detects brand pin changes. `engine-style.ts` identifies styles inlined by the
  documents engine. `components.ts` (`brand-scan`) fails on a consumer component named like an
  expert component, exceptions in the consumer's `brand-scan.json`, run by os and the trainer hub.
  `markers.ts` (`brand-markers`) measures the list markers of the pages a consumer names, the
  rule being `tokens/marker.css`. `browser.ts` opens pages for both measuring scans.
  `elements.ts` (`brand-elements`) uses `element-page.ts` to measure the shared elements on the
  design-system pages from `brand-elements.json`. `element-source.ts` checks element-named source.
  `retired.ts` (`brand-retired`) fails on a line of `verbal.json`'s `retired` list in
  the built folders or files a consumer names.
- `README.md` and `docs/*.md`: what a consumer reads. The README holds what the package is, the
  install line, the most used imports, the checks by name and the links; every other consumer fact
  goes in the `docs/` file that owns its topic (`exports.md`, `elements.md`, `header.md`,
  `assets.md`, `checks.md`), which ships in the package.
- `catalog/`: the catalog, one Astro app in scaffolding's catalog shell (`catalog/astro.config.ts`,
  preset `catalog()`), built to `dist/` and published by the reusable Pages workflow at
  `https://hackersandwizards.github.io/brand/`. Its root is the brand portal, generated from this
  repo's files only by `catalog/portal.ts`, which the route `pages/index.html.ts` runs in its own
  process, with `catalog-assets/` (the elements as one stylesheet and the
  PNGs the inlined SVGs embed) from their own route and the tracked files it links copied beside it
  (`files.ts`). The element stories sit in `catalog/stories/` at `/catalog/`, each in the tile
  `catalog/Element.astro`, and the expert components' stories beside them, in `ExpertFrame.astro`,
  whose stylesheet `catalog/expert.css` compiles the apps' Tailwind stack for those pages alone. The portal's former
  address `catalogue.html` (route `pages/[former].html.ts`) forwards to the root with its anchor.
  The tests in `test/catalog/` read `dist/` after the build.
