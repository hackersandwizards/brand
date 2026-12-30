# CLAUDE.md

The hackers&wizards brand as one package, `@hackersandwizards/brand`: tokens, the print layer and
static fonts, logos, the expert UI layer, and the checks each consumer runs in its own gate
(colours, copies, components, shared elements, retired lines) and by hand (list markers).

This repo is public on GitHub (`github.com/hackersandwizards/brand`), its history included.
Consumers install it as a Git dependency pinned to a tag,
`git+https://github.com/hackersandwizards/brand.git#v<version>`, which needs no GitHub access. No
registry. `"private": true` stays: nothing is ever
published to a registry. A release is a lightweight tag `v<version>` matching `package.json`
(`git tag v<version>`, never `-a`), so a consumer's `bun.lock` records the commit rather than a tag
object. Nothing here writes into another repo: no sync, no copy script.

**Anyone can read this whole repo, its history included.** Nothing goes in that may not be
public: no price, rate, discount, margin, offer, invoice, client term, client document, personal
data or secret.

## Layout

`docs/layout.md` says where each part of the repository lives. Beyond it:

- `generated/` is built from `tokens/`: never edit it, run `bun run tokens`.
- A retired file under `applications/` is deleted; git history keeps it.
- No person's mail signature lives here, since each carries personal data: os renders those from
  its people records.
- A new path in `EXCEPTIONS` (`scan/tree.ts`) needs a reason `docs/checks.md` states.
- `docs/agent-work/` stays out of the package.

## Commands

- `bun run check`: scaffolding's runner (`scaffolding check`): format, ESLint, Oxlint, styles,
  typecheck, structure, coupling, import cycles, shell, markdown, spaces, confidential, licenses, the fast tests, the catalog build and the item
  check (`admin`) side by side, then `check:integration` and `check:catalog` side by side, then
  `check:tokens` (the freshness of `generated/`). The catalog tests cover the built portal and
  stories, including `brand-elements` and AA text contrast over every story.
  `scaffolding.browser` names `check:integration` and `check:catalog`, the steps that start a
  browser, which `bun run check --no-browser` and a push raising only the scaffolding or admin pin
  leave out. On the 32-core workstation the full gate took 64.1 s with a one-minute load
  between 47 and 70. The stock hooks and the changed gate they use are documented in
  `.githooks/README.md`.
  `bun install` points `core.hooksPath` at `.githooks/`.
- `bun run scaffolding shell` runs ShellCheck over tracked shell scripts. `bun run scaffolding markdown`
  lints every tracked Markdown file, including content records. Add `--fix` to apply markdownlint's fixes.
- `bun run test` runs the fast suite with Vitest on Bun, including in the changed gate for source
  pushes. `bun run check:integration` runs the tests that launch a browser or produce build
  artifacts. After `bun run build`, `bun run check:catalog` tests `dist/`.
- `bun run scaffolding-explore` runs the property tests with a fresh seed and 512 cases each. Pass
  `--seed <seed>` to replay a run.
- `bun run mutation` runs Stryker outside the gate with a 15-minute cap and writes
  `.stryker-reports/mutation.json`. Its source scope is in `stryker.config.mjs`; the Vitest
  unit project lists the suites run under mutation. Only in-process tests exercise mutants.
- `bun run scaffolding fix` runs `eslint --fix` and then `prettier --write`.
- `bun run dev` (alias `bun run catalog`): the catalog's Astro dev server at
  `http://127.0.0.1:4326/` (`http://brand.localhost` where Caddy proxies it): scaffolding's preset
  drops the `/brand` base in dev and redirects `/brand/...` there. The portal reads the working tree
  afresh on each request. `bun run build` writes `dist/`, whose `index.html` also opens from disk. The portal's header links every catalog
  `expert/catalogs.json` lists at its published address.

## Rules

- A brief that sets a shared element's value for one scale or surface runs `blind-review` first,
  scored on every surface that renders the element, before the value changes.
- A brand file changes here, then `manifest.json` and `bun run tokens` follow in the same commit.
  Other repos take it from the package and never commit a copy of a brand file.
- The catalogue and `applications/` state the brand as it is now: what each asset or family is,
  where it goes, its files. They carry no decision state, decision id, decision date, to-do or
  review score, and a comment in a file the package exports states how to use the token or
  element, never its history: no score, review, date, decision or item id or person. That tracking
  lives in the item files and reports under `docs/agent-work/`, or in the commit message.
- Nothing about another repo goes on the portal: each system shows its components on its own
  design-system page, whose URL `catalog/portal/systems.ts` links.
- The package holds the core only: tokens, generated formats, print and expert layers, the shared elements, fonts with
  their OFL texts, the area marks with their Lucide licence, small logos,
  the press photos, `verbal/`, `manifest.json`, the LinkedIn post renderers and prompts
  `applications/linkedin-visuals/*.ts` and `*.txt`, the slide sketch prompt `applications/slide-visuals/*.ts` and `*.txt`, the mail signature template `applications/mail-signature/`, the README's reference pages `docs/*.md`, the element tile a consumer's catalogue shows (`catalog/Element.astro`, exported as `./Element.astro`, with `ElementScript.astro` and the samples `element-demos.ts` and `player-demo.ts`), the consumer checks `scan/*.ts` with the one dependency they need, `puppeteer-core` (the two LinkedIn renderers need `sharp`, which the consumer installs), and `LICENSE`. `test/package.test.ts` fails on anything else.
- A consumer runs a brand command as `bun run <name>`, never `bunx`, which downloads a same-named
  npm package where none is installed. From Python, HTML or a skill, it reads an exported file at
  its path in `node_modules/@hackersandwizards/brand/`. Renaming a command, changing its arguments
  or moving an exported file breaks consumers: the release commit names it. A change of
  devDependencies alone ships nothing and is no release.
- The two engines are their own packages, and their components never enter this one: slides in
  `@hackersandwizards/slides`, the document base, the document components and the PDF renderer in
  `@hackersandwizards/documents`. Their values do, every one of them:
  `tokens/stage.css` holds every length and step the slide engine
  draws, `tokens/document.css` the document engine's, and an engine keeps only `var()` roles on them. Each shows itself in its own catalog, which the portal
  links; nothing here reads an engine.
- The expert components (`expert/components/`) are the UI pieces two systems both render, this
  repo's own: a component one system alone uses stays in that system. Where the apps
  differ on purpose, the difference is a prop or a token the app sets, never a fork: the hub's
  `--dim-floor` of 70% lifts every `text-foreground/65` to its projector rule, and a hub pill on a
  card passes its own `color`. Their CSS lives in `expert/expert.css`; a consumer adds
  `@source` on `expert/components` so Tailwind sees their classes. The internal header, the one
  frame every internal system and page wears (`AppHeader.astro`), is plain CSS in
  `expert/header.css`, so a static or generated page links or inlines it.
- Only the print masters (the CMYK TIFF and the 4096 px emoji PNG) and the PNG, PDF and
  AI files under `applications/` live in Git LFS (`.gitattributes`). `.lfsconfig` keeps clones
  from fetching them; a consumer's `bun install` unpacks GitHub's tarball, `git archive` of the tag,
  which `export-ignore` in `.gitattributes` narrows to the files `files` names. `bun install` here fetches all but the TIFF, as the catalog shows them, and `git -c lfs.fetchexclude= lfs pull` fetches every one. Every file the package ships is
  a plain Git file, and `test/package.test.ts` fails where the tag archive differs from the packed list or holds an LFS file.

## Behavioral rules

Project rules live in `.claude/rules/*.md`. Read and apply them each session. Claude loads them
natively. Codex and pi must read the directory themselves. Ignore the global `~/.claude/rules` set
in this repository. These project rules supersede it. The rules and skills under `.claude/` are
mirrored from the agent-config hub (`~/.claude/scripts/sync-agent-config.sh`): change them there,
never here.
