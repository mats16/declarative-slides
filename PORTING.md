# Porting build_slides.py to TypeScript

Stage 1 of the plan: the TS library must produce **the same output as the Python implementation** in ai-desktools (`skills/build-slides/scripts/`). Appearance changes come later; do not "improve" anything while porting.

- Python source (read only, never edit): `<ai-desktools checkout>/skills/build-slides/scripts/` (`build_slides.py`, `gapi.py`, `notes.py`, `template.py`, `lint.py`, `textlint.py`, `brand.py`).
- Deck output (requests, `local.json`, meta, specimen pages, page hashes) no longer follows Python: its expected values are `fixtures/slides/` (rewrite with `OD_WRITE_FIXTURES=1 bun test`). The Python files below stay as the record and as inputs.
- Since 2026-12-03 the theme and page JSON have keys Python does not have (docs/slides-layouts.md), and since 2026-12-05 the JSON is `slides/v2` only (Python reads v1). The keys, errors and schema are no longer Python's: the schema test compares with `fixtures/slides/schema.json` and the error cases with `fixtures/spec/` (our own expected values). The samples still resolve to Python's `resolved.json`.
- Golden output: `fixtures/python/<theme>/` (`resolved.json`, `requests.json`, `local.json`, `masters.json`, `phrases.json`, `meta.json`), `fixtures/python/text.json`, `fixtures/python/schema.json`. Regenerate with `python3 tools/export_python.py <ai-desktools checkout>`. Do not edit `tools/export_python.py` (other tasks run in parallel). To dump more Python cases, write your own `tools/export_<task>.py` that writes under `fixtures/<task>/`.
- Do not commit. Do not touch files owned by another task (below). If you need a change in a shared file, write it in your final report instead.

## Conventions

- Bun workspace. `bun test` runs every `*.test.ts`. `bunx tsc --noEmit -p .` must pass.
- Write against Node APIs (`node:fs`, `node:path`, `node:crypto`, global `fetch`), not Bun-only APIs, because the npm package runs on Node too.
- Strings: Python indexes code points; JS indexes UTF-16. Wherever Python indexes or slices a string, or counts `len()`, use `chars()` from `@od/core/py`. Slides API text indexes are UTF-16 (`u16`), so `s.length` in JS is the API index.
- Numbers: Python `round(x)` / `round(x, n)` is banker's rounding on the exact binary value: use `pyRound`. `math.fsum` → `fsum`. `sum()` → sequential `sum`. Keep the same order of float operations as Python so results are bit-identical.
- `sys.exit("message")` → `throw new OdError("message")` (`@od/core/errors`), with the same Japanese message.
- Python module-level mutable state (`use_theme`, `use_palette`, `_SWAP`, `_NAMED`, `PALETTE`, `TEXT_EM`, `PHRASES`, `MONO`, `COPYRIGHT`, …): keep it as module-level state in TS for now (one build at a time), and mark it with a one-line comment `// shortcut: module state like Python globals; move to a context object before building decks in parallel.` Do not redesign.
- Keep names close to Python (`card_h` → `cardH`) and keep the Python docstrings as short Japanese comments where they explain why.
- Compare JSON by value (deep equality after `JSON.parse`), not by text: Python writes `2.0`, JS writes `2`.
- Desk settings (`desk.toml`) are not read by the library. Values like the copyright notice and company come in as arguments. The fixtures were exported with copyright `© Example` and company `Example`.

## Already ported (use, do not rewrite)

- `packages/core/src/py.ts` (`pyRound`, `fsum`, `chars`, `isSpace`, `isDigit`, `rstrip`, `strip`, `sum`)
- `packages/core/src/brand.ts` (font tables from `fonts.gen.ts`, `FONT`, `JP_FONTS`, `MONO_DEFAULT`, `WHITE`, `TEXT`, `RULE`, `COPYRIGHT_PT`, `themeFont`, `themeMono`, `needBrand`, `JA`)
- `packages/core/src/text.ts` (`emWidth`, `useFont`, `flow`, `autoBreaks`, `lineBreaks`, `wrapLines`, `runLines`, `estLines`, `phraseParts`, `phraseCuts`, `phrasePrefetch`, `state.phrases`), verified on 5,058 cases
- `packages/core/src/budoux.ts` (`segment`, same cuts as Python's budoux 0.9.3), `packages/core/src/color.ts` (`lum`, `contrast`)
- `packages/slides/src/consts.ts` (layout constants, color roles, spec constants), `packages/slides/src/measure.ts` (`allBold`, `numW`, `cardGrow`, `cardPx`, `cardTop`, `cardItems`, `cardH`, `tableGrid`, `cellParts`, `tableH`, `bandH`, `cols`, `specTextH`, `firstPt`, `specPlain`)
- Built-in themes: `packages/slides/themes/*.json`

## Tasks and file ownership

| Task | Owns | Python | Done when |
|---|---|---|---|
| deck | `packages/slides/src/theme.ts`, `deck.ts`, `local.ts`, `packages/slides/test/deck.test.ts` | theme state and files (`use_theme`, `use_palette`, `paint`, `hex_of`, `fixed`, `num_ink`, `theme_pages`, `read_theme`, `load_theme`, `theme_from`, `deck_layouts`, `use_layouts`, `refont`, `resolved`, …), `class Deck`, `make_deck`, `local_json`, `iconify` (URL only, no network check) | Replaying each `fixtures/python/<theme>/resolved.json` through `Deck` (the same calls `spec_page` makes: page method, element calls with `link` mapping, band, source, note, then `finish`) and `resolved()` gives `requests.json`; `themePages` gives `masters.json`; `localJson` gives `local.json`. All three themes |
| spec | `packages/slides/src/spec/*.ts`, `packages/slides/test/spec.test.ts` | `SPEC_EL` … `SPEC_TYPES`, `spec_ok`, `spec_check`, `spec_color`, `spec_md`, `widest_em`, geometry helpers, `spec_bullets`, `image_ratio`, `class SpecPage`, `spec_files`, `spec_page`, `spec_where`, `spec_schema`, `spec_brief`, `spec_upgrade` | `specPage` on the sample JSON files (`skills/build-slides/samples/json/`, copy them to `fixtures/samples/`) gives `resolved.json` for all three themes (use a recording fake Deck until the deck task lands; the resolved form does not depend on Deck output except page ids). `specSchema()` deep-equals `schema.json`. Error messages for invalid pages match Python (export a set of invalid pages and their messages) |
| render | `packages/slides/src/svg.ts`, `raster.ts`, `browser.ts`, `viewer.ts`, `html.ts`, `packages/slides/test/render.test.ts` | new code | `toSvg(page)` draws every element kind in `local.json` (shapes incl. round rectangles and the `SHAPES` set, lines and connectors with arrowheads, text runs with font, size, bold, color, links, paragraphs and alignment, tables with merges, borders and fills, images, page background, theme colors from the master's color scheme). `render` rasterizes with `@resvg/resvg-wasm` and encodes WebP quality 80 (`large` 1600×900, `medium` 800×450 default, `small` 200×113), to files or base64. `html` writes one self-contained `index.html` from `browser` + `viewer`. Follow "アプリに組み込む（webview）" in the plan |
| google | `packages/slides/src/google/*.ts`, `packages/slides/test/google.test.ts` | `gapi.py` (auth order, `request` retry rules, 429 hold, `pace` file format, `batch`, `thumbnail`, `upload`, `file_id`, `guard`, `stamp`, `slide_ids`, `user`), `notes.py` (what build needs), `pages_of`, `build_plan`, `build`, `cmd_plan`, `notes_changed`, `carry`, `placed_path` and friends | Offline tests with a fake `fetch` reproduce the Python selftest scenarios for `request`, `pages_of`, `build_plan`, `build` (kept pages, rebuilt pages, reorder, delete, notes only, screen edits stop the build). No proxy (`route`) |
| template | `packages/slides/src/template.ts`, `packages/slides/test/template.test.ts`, `tools/export_template.py`, `packages/slides/assets/blank.pptx`, `fixtures/template/` | `template.py` (all), `deck_parts`, `theme_reqs`, `theme_diff` | Every assertion of `template.py --selftest`; specimen and styles requests equal Python for each built-in theme |

The plan is `<ai-desktools checkout>/docs/plans/2026-12-02-local-slide-rendering.md`.

## Status (2026-12-02)

All rows above are done and match Python on the fixtures: `bun test` runs 296 tests (text 5,058 cases; deck, spec, engine, google, template, render, v2). `packages/slides/src/engine.ts` joins them (`loadDeck`: deck.json → resolved requests, the same as Python for all three themes, with BudouX in JS). `cli.ts` is the `dslides` command. `spec/v2.ts` reads `slides/v2` (color names by use; read as v1 inside, so requests do not change). `upgrade.ts` promotes `raw` arguments to keys.

Not done in this stage: lint.py (the presentations.get lint) is still Python only; `compare` (Google vs local) and closing the gaps between SVG and Google come in the next stage.

Later (#7): part of lint.py is in `lint.ts`, split into JSON, layout and Google layers; which rules moved and which stay in Python is in [docs/lint.md](docs/lint.md). `tools/export_lint.py` writes the Python findings to `fixtures/lint/python/`.
