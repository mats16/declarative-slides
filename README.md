# declarative-documents

English | [日本語](README.ja.md)

Create office documents declaratively (slides and docs).

A library that compiles declarative slide JSON into both local SVG and Google Slides. It is used by `build-slides` in [AI Desk Tools](https://github.com/mats16/ai-desktools).

| Package | Contents |
|---|---|
| `d2slides` | Resolves and lays out JSON pages (`slides/v1`), then draws them as SVG, WebP and `index.html`, or builds them in Google Slides. The CLI is `d2slides` |
| `@od/core` | Shared internals, not published (glyph width tables, Japanese line breaking, BudouX, color contrast, Python-compatible rounding) |

`d2docs` (Google Docs) comes later. `packages/docs` is an unimplemented placeholder and is not published to npm.

Local rendering decides the lines from the glyph widths in the font files before drawing (the same lines in the CLI, the browser and `index.html`). How it works and the measured values are in [docs/rendering.md](docs/rendering.md).

## Status

The Python implementation in ai-desktools (`build_slides.py`) is being ported to TypeScript with the same output. The resolved form is checked against the samples in `fixtures/python/` (Python output). The build requests and the presentations.get shape diverged from Python when boxes became a group of a background and a text frame; their expected values are in `fixtures/slides/`. Narrowing the gap between local SVG and Google comes next. See [PORTING.md](PORTING.md) for how the port proceeds.

## Install

For now, use the standalone binaries from [GitHub Releases](https://github.com/mats16/declarative-documents/releases). They are built for macOS arm64, Linux x64 and arm64, and need neither Node nor Bun ([downloading on macOS](docs/release.md#macos-でのダウンロード)).

Publishing to PyPI starts after the license work for bundled components (#38) and the first-time setup are done. **The commands below work after the first PyPI release:**

```sh
uvx d2slides --version            # with uv (a PyPI wheel; inside is the standalone binary that needs neither Node nor Bun)
pip install d2slides              # with pip only (pipx run d2slides also works)
```

The PyPI wheels are for macOS arm64 and Linux x64 and arm64 (glibc). Release candidates are planned for TestPyPI; once published, use `uvx --default-index https://test.pypi.org/simple/ --from d2slides==<version> d2slides` ([release steps](docs/release.md)).

## Usage

```sh
d2slides lint deck.json --copyright "© 2026 Example, Inc. All rights reserved."   # check JSON and layout (--presentation <URL> also checks a saved deck; docs/lint.md)
d2slides render deck.json --copyright … --out render              # p-01.webp … (default medium, 800×450, quality 80)
d2slides render deck.json --copyright … --pages 3,5 --base64      # [{"page", "mimeType", "data"}]
d2slides html deck.json --copyright … --out view                  # a single index.html (opens from file://; fonts are WOFF2 subsets of the characters used)
d2slides template save <template URL> --out tpl                   # save masters, layouts and decoration images
d2slides render deck.json --copyright … --template tpl --out render  # draw the cover and section decorations locally with the saved template
d2slides serve deck.json --copyright …                            # redraw whenever the JSON changes
d2slides build <Google Slides URL> deck.json --copyright …        # build only the pages that changed
d2slides thumbnails <Google Slides URL> --size large --lossless --out img
d2slides compare deck.json --presentation <Google Slides URL> --copyright … --out cmp   # draw locally at the size of Google's images and compare (saved in cmp/google)
d2slides compare deck.json --google cmp/google/medium --copyright … --out cmp           # compare again with the saved images (no Google calls)
d2slides schema --brief --v2                                      # quick reference for slides/v2, which names colors by their use
```

From the library, pass a JSON file path or a JSON value and get back the contents of a self-contained `index.html` (fonts, images and lint results embedded). When you pass a value, paths inside it and `assetsDirs` resolve from the current directory.

```ts
import { htmlSlides } from "d2slides";
const html = await htmlSlides("deck.json", { copyright: "© 2026 Example, Inc." });
const html2 = await htmlSlides({ apiVersion: "slides/v1", kind: "page", title: "見出し", body: [] });
```

The viewer shows its controls (previous, page number, next, and the ⋮ menu) over the bottom left of the page only while the mouse is over them. Keys: ← →, Home, End (pages), N (notes), L (laser pointer), Shift+L (pen; while it is on, the panel shows a pen and an eraser, and pressing the pen picks red, black, blue or green), E (erase drawn lines; they also clear when the page changes), C (checks), F (full screen), Esc (stop the laser or pen). `#p12` opens that page.

Change the title position, body area and footer position with the theme's `pageLayouts` and `footer`, and pick a page layout per page with `pageLayout` (built in: `page`, `image-left`, `image-right`, plus `cover` for covers and `section` for section pages). Place cover and section decoration images in the layout's areas (`areas`) or the page background (`background`, with a translucent color laid over it by `overlay`); `"fit": "cover"` fills the frame with the image and crops it at the center. See [docs/slides-layouts.md](docs/slides-layouts.md) and `fixtures/parity/deck_layouts.json` for how to write them and examples.

Run `d2slides` with no arguments to list every command. The Google token comes from `GOOGLE_OAUTH_ACCESS_TOKEN`, or else from `GOOGLE_APPLICATION_CREDENTIALS` or gcloud ADC.

To have an AI agent (such as Claude Code) build slides, install the user skill [skills/declarative-slides](skills/declarative-slides/SKILL.md) (it writes the JSON, checks it with lint and WebP, and publishes to Google Slides when asked).

## Development

Use Bun 1.4.5 (pinned in `.bun-version` and `packageManager`). The generated viewer changes with the Bun version, so generate and test with the same version.

Bun runs the TypeScript entry points directly. The public package for Node is built into `dist/npm` with `bun run build:npm`. Release steps and artifacts are in [docs/release.md](docs/release.md).

```sh
bun install
bun test
bunx tsc --noEmit -p .
python3 tools/export_python.py <ai-desktools checkout>   # regenerate the Python samples (same for export_spec.py, export_google.py, export_template.py)
bun run build:bin   # standalone binary dist/d2slides (needs neither Node nor Bun); run it with sh tools/smoke_bin.sh dist/d2slides
bun run build:npm   # the public npm package dist/npm (JS bundling the dependencies and @od/core, types, wasm and themes)
bun run test:node   # install the packed tarball of dist/npm in an empty folder and run it with Node, npx and bunx
OD_LIVE_FOLDER=<Drive folder ID> bun test packages/slides/test/live.test.ts   # build in real Google (opt-in only; docs/live-check.md)
OD_UPDATE_COMPARE=1 bun test packages/slides/test/compare.test.ts   # after improving rendering and narrowing the gap with Google, rewrite the expected values (docs/compare.md)
```
