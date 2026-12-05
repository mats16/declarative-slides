---
name: declarative-slides
description: >-
  Write slide decks as declarative JSON (slides/v1) with the kumu CLI - lint the JSON and look at every page rendered from SVG to WebP until it reads well. Separately, publish a finished deck.json to Google Slides and check the pages Google draws. Use when asked to make or revise slides or a presentation 「スライドを作って」「このページを直して」「見た目を確かめて」, when a folder has deck.json with "apiVersion": "slides/v1", or when asked to put a finished deck on Google Slides 「Google Slides に公開して」「Google で組んで」「Google の見た目を確かめて」.
---

# Building slides from declarative JSON (kumu)

Write each page as JSON, then render it locally with `kumu` to check it. kumu decides positions, sizes, line breaks and colors, so the JSON only says what to show and with which component.

This skill covers two separate tasks:

- **Build the slides**: write the JSON, then finish it with lint and by looking at the WebP images rendered from SVG. The steps under "Build the slides" below are all this task needs.
- **Publish to Google Slides**: only when the user asks, build the finished deck.json into Google Slides and check the images Google draws. See [references/google-slides.md](references/google-slides.md).

## Setup: find the CLI

```sh
kumu --version
```

Release assets through `v0.2.0` still contain `dslides` (through `v0.1.0-rc.2`, `d2slides`); a repository rename does not change their filenames, package names or executable names. The runner table and archive fallback below require a release published as `kumu`. Until the first such release, use Bun 1.4.5 in a checkout containing the rename: run `bun install --frozen-lockfile` and `bun run build:bin`, then read `kumu` below as `./dist/kumu` from that checkout (or its absolute path).

For a `kumu` release, if it is not on PATH, run it with whatever runner the environment has (read `kumu` below as that command). They all run the same CLI.

| Runner available | Command |
|---|---|
| uv | `uvx --from <matching release wheel URL or local .whl> kumu` |
| Node 24 or later | `npx -y -p @mats16/kumu kumu` |
| Bun | `bunx --bun -p @mats16/kumu kumu` |
| None | Download the standalone binary (`kumu-darwin-arm64`, `-linux-x64`, `-linux-arm64`) from [GitHub Releases](https://github.com/mats16/kumu/releases) with `curl -LO`, then `chmod +x` it |

Get release assets from [GitHub Releases](https://github.com/mats16/kumu/releases). For uv, choose the wheel matching the host: `macosx_13_0_arm64` for Apple Silicon macOS, `manylinux_2_28_x86_64` for glibc Linux x64, or `manylinux_2_28_aarch64` for glibc Linux ARM64. For example, the Apple Silicon macOS wheel of a `kumu` release is `kumu-<PEP 440 version>-py3-none-macosx_13_0_arm64.whl`. Use `uvx kumu` only when the configured PyPI index actually provides the package.

If npm cannot resolve the package, use the release's `.tgz` URL with `npx -y -p <tgz URL> kumu` or `bunx --bun -p '@mats16/kumu@<tgz URL>' kumu`. Bun requires the package name before the URL. If no asset supports the host, report that rather than choosing another platform's asset.

To keep a deck looking the same when it is rendered again later, reuse its release-specific asset URL or pin a version that the registry actually lists (`npx -y -p @mats16/kumu@<published-version> kumu`, `bunx --bun -p @mats16/kumu@<published-version> kumu`). Record the CLI version with the deck.

The first render downloads fonts (Noto Sans JP and others) from Google Fonts into `~/.cache/d2slides/fonts`. Without network access it stops.

Every render command takes the copyright notice shown at the bottom left of each page (`--copyright "© 2026 Example, Inc. All rights reserved."` or the `OD_COPYRIGHT` environment variable). Ask the user for the value. Do not guess it.

If the cover should show a company name, set `export OD_COMPANY="<company name>"` in the shell used for the workflow. Keep the same value for local lint/render and Google new/plan/build/compare; the CLI defaults it to empty on each invocation and does not read it back from an existing deck. You can instead pass `--company "<company name>"` to every compiling command.

## Build the slides

Copy this checklist and check off each step as you go.

```
- [ ] 1. Decide what the deck says and the order of pages (one message per page)
- [ ] 2. Write deck.json and the page JSON files
- [ ] 3. Fix what lint reports (until there are 0 errors)
- [ ] 4. Render to WebP and look at every page (after a fix, go back to 3)
```

### 1. Decide the order of pages

- Each page says one thing. The title is a short sentence stating that page's conclusion (not 「現状」 but 「集計を待つ時間が半分になった」).
- The first page is a cover (`type: "cover"`). Past 12 pages, add a divider (`type: "divider"`) for each chapter.
- You may show the page order to the user before writing JSON (the longer the deck, the more it pays to agree first).

### 2. Write the JSON

Put one page in each file and list them in order in `pages` of `deck.json`. Every file uses `slides/v1` (colors are written by role).

```json
{"apiVersion": "slides/v1", "kind": "deck", "name": "データ基盤の見直し", "theme": "white",
 "pages": ["01-cover.json", "02-flow.json"]}
```

```json
{"apiVersion": "slides/v1", "kind": "page",
 "kicker": "これから", "title": "取り込み・整形・集計を 1 本の流れにする",
 "body": [{"type": "row", "arrows": true, "items": [
   {"type": "card", "num": 1, "title": "取り込む", "text": "届いたままの形で残す"},
   {"type": "card", "num": 2, "title": "整える", "text": "- 型をそろえる\n- 重複を外す"}]}]}
```

- Choosing components, markup, images and icons, and common mistakes: [references/authoring.md](references/authoring.md).
- Every page type and component with its keys, an example, and an image of a rendered page: [references/components.md](references/components.md). Before using a component for the first time in a deck, open its image to see how it looks.
- For what each key means and its allowed values, print `kumu schema --brief` when you need it (it matches the installed version; do not write keys from memory).
- A 4-page sample that passes as is: [examples/minimal/](examples/minimal/). A page that uses each component: [examples/gallery/](examples/gallery/) (copy the closest page and change its content).

### 3. Fix what lint reports

```sh
kumu lint deck.json --copyright "…"
```

- Read `diagnostics` in the output. If there is any `severity: "error"`, the exit code is 1. Always fix errors. A warn may stay if there is a reason, but tell the user which ones you left.
- `where` (for example `02-flow.json.body[0].items[1]`) is the place to fix. `estimate: true` means a prediction, so confirm it in the images of step 4.
- If the JSON itself is wrong, the command stops with a Japanese error before any diagnostics (`<file>.body[0]（row）: 知らないキー h（書けるもの: …）`; for a near miss it adds `近いもの: <key>`). It names the place and the allowed values; fix it to match.

### 4. Render to WebP and look

```sh
kumu render deck.json --copyright "…" --out render              # render/p-01.webp … drawn from SVG (800×450)
kumu render deck.json --copyright "…" --pages 2 --size large --out render   # details at 1600×900
```

**Open the images one page at a time and look at them.** lint only reads positions and lines, so problems such as too much space, crowding, or a page that does not get its point across show only in the images. The checklist for what to look at is in [references/visual-review.md](references/visual-review.md).

After a fix, go back to step 3 and repeat until both lint and the images pass.

If the user wants to page through the deck themselves, give them `kumu html deck.json --copyright "…" --out view` (a single `view/index.html` that opens on its own) or `kumu serve deck.json --copyright "…"` (re-renders each time the JSON is saved; http://localhost:8080 by default).

## Rules

- Do not tune the look by writing positions (`x`, `y`) or color values (`#FF0000`). With components and color roles (`ACCENT`, `PANEL`, and so on), pages stay intact when the theme changes. Use `x` and `y` only inside a `frame`.
- `raw` (writing outside the defined shapes) is the last resort. lint flags it for review.
- Write only words, numbers and names found in the material the user gave you. Put a source line (`source`) on pages with numbers.
- Always fix the JSON, never the output.
- When the JSON is right and the result is still wrong (Google and local differ, a lint false positive, an automatic color that does not fit its ground), the fix belongs in kumu. Work around it in the JSON only as far as the user needs, and leave an issue: [references/reporting-issues.md](references/reporting-issues.md).
