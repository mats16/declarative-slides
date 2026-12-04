# AGENTS.md

Create office documents declaratively (slides and docs). It compiles declarative slide JSON into both local SVG and Google Slides, and Markdown documents into Google Docs. See [README.md](README.md) (Japanese: [README.ja.md](README.ja.md)) for the CLI and [PORTING.md](PORTING.md) for the rules of the port from Python.

## Layout

- `packages/core` (`@od/core`, private): glyph width tables, Japanese line breaking, BudouX, color contrast, the text rules shared by slides and docs lint (`textlint.ts`), Python-compatible rounding, font file metrics (`font.ts`) and WOFF2 subsetting (`subset.ts`, Node only).
- `packages/slides` (`dslides`): `spec/` (JSON validation and resolution), `deck.ts` and `theme.ts` (Slides requests), `engine.ts` (`loadDeck`), `compile.ts` (exclusive use of shared settings), `scene.ts` (lines, baselines and fonts of text, shared by every local output; docs/rendering.md), `svg.ts`, `raster.ts`, `html.ts` (local rendering), `browser.ts` and `renderer.ts` (`compileDeck`, `createRenderer`; the webview entry, docs/rendering.md), `lint.ts` (JSON, layout and Google checks, docs/lint.md), `compare.ts` (local vs Google images, docs/compare.md), `google/` (Slides API), `template.ts`, `cli.ts`.
- `packages/docs` (`d2docs`, private): `doc.md` → Google Docs (`md.ts`, `doc.ts`, `write.ts`, `google.ts`), checks of the built document (`check.ts`, `lint.ts`), `cli.ts` (`dslides` hands a `doc.md` with `apiVersion: docs/v1` in its front matter to it). Python parity: `fixtures/docs/` (`python3 tools/export_docs.py <ai-desktools checkout>`). See packages/docs/README.md.
- `fixtures/python/`: golden output from the Python implementation. Text, masters and the Deck replay (`resolved.json`) still compare against it by value. The samples' resolved form is `fixtures/slides/<theme>/resolved.json`: the same as Python's except `loc`, which follows the renamed keys.
- `fixtures/spec/`: invalid and edge pages with their errors, warnings and resolved form. Copied from Python once; our own expected values since slides/v2 (rewrite with `OD_WRITE_FIXTURES=1 bun test packages/slides/test/spec.test.ts`).
- `fixtures/slides/`: expected Deck output (requests, `local.json`, meta, specimen pages, page hashes). Deck output no longer follows Python since boxes became a background plus a text frame in a group (docs/slides-text-shape-grouping.md).
- `fixtures/corpus/`: generated specimens for differential testing of line breaks against Google (`packages/slides/tools/gen_corpus.ts`; Google images in `fixtures/compare/corpus/`). A holdout: never use it to choose values (docs/compare.md).
- `fixtures/fit/`: specimens that measured how far Google lets a line overflow before wrapping (`packages/slides/tools/gen_fit.ts`; Google images in `fixtures/compare/fit/`). Use these to choose line-break values (docs/rendering.md).
- Remaining work and its order is tracked in issue #12. One issue per PR.

## Commands

Use Bun 1.4.5 (`.bun-version`). Other versions change the generated viewer.

```sh
bun install
bun test                      # every *.test.ts
bunx tsc --noEmit -p .        # must pass
bun run test:node             # build dist/npm, pack it, install the tarball in an empty folder, run Node, types, npx, bunx
OD_LIVE_FOLDER=<Drive folder ID> bun test packages/slides/test/live.test.ts   # real Google; opt-in only, see docs/live-check.md
OD_LIVE_FOLDER=<Drive folder ID> bun test packages/docs/test/live.test.ts     # the same for d2docs
bun packages/slides/tools/gen_viewer.ts   # rerun after editing browser.ts, viewer.ts, svg.ts, html-entry.ts
bun packages/slides/tools/gen_skill_gallery.ts   # rerun after editing skills/declarative-slides/examples/gallery or the local rendering
bun packages/slides/tools/gen_fonts.ts   # rerun after adding a font to TEXT or MONO (the fonts a theme's font and mono accept)
```

Before handing off a change, `bun test` and `bunx tsc --noEmit -p .` must pass. Also run `bun run test:node` when touching the public entry or packaging. Releases follow [docs/release.md](docs/release.md).

## Rules

- Write against Node APIs (`node:fs`, `node:path`, `node:crypto`, `fetch`); the npm package runs on Node. Bun-only APIs are for `tools/` and tests.
- The compile modules (`engine.ts`, `theme.ts`, `deck.ts`, `spec/`, `compile.ts`) also go into the browser bundle: they import Node APIs from `#host` and read files through `read.ts`, never from `node:` directly.
- The page JSON is `slides/v2` only (colors by use; `slides/v1` and its upgrade are gone). Its keys and errors are our own; inside, colors are still the v1 names the Deck and theme slots use (`spec/v2.ts` converts on read). The schema is compared with `fixtures/slides/schema.json`. Compare JSON by value (Python `2.0` equals JS `2`).
- Deck output is checked against `fixtures/slides/`. If a change alters it, rewrite it with `OD_WRITE_FIXTURES=1 bun test`, then run `bun test` again, and explain why in the PR.
- Count and index strings with `chars()` from `@od/core/py` (Python indexes code points, JS UTF-16). Slides API indexes stay UTF-16. Use `pyRound` for rounding and `fsum`/`sum` for sums; keep the float operation order.
- User-facing errors are `OdError` (`@od/core/errors`) with Japanese messages.
- Theme, glyph widths, assets, etc. live in module state and are guarded by `compile()` (`packages/slides/src/compile.ts`), one compilation at a time. New shared state must be set inside that guard.
- Copyright notice and company name come in as arguments. The library never reads `desk.toml` or host-specific settings.
- `src/viewer.gen.ts` is generated: rerun `gen_viewer.ts` instead of editing it.
- To add a new element or setting to the JSON, follow [docs/new-element.md](docs/new-element.md).
- Code comments, test names and user-facing text are in Japanese. Comments state only the why the code cannot show.
- A shortcut with a known limit gets `// shortcut: <limit>. <when to fix>`.

## Git

- Branch from `main`. Commit with `git commit -s` (Signed-off-by).
- Commit titles and PRs are in English.
