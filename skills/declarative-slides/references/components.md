# Page types and components

Every page type and component, with the keys it takes, a short example, and a rendered sample page. Each sample is a page of [examples/gallery/](../examples/gallery/) (a 24-page deck that passes lint without errors). Open the image to see how the component looks, and the JSON file to see a full page that uses it.

The meaning and allowed values of each key are in `dslides schema --brief --v2` (it matches the installed version). How to choose between components is in [authoring.md](authoring.md).

## Contents

- Keys every component takes
- Page types: `page`, `cover`, `divider`, `slide`, page layouts and backgrounds
- Text: `text`, `label`
- Cards and numbers: `card`, `stat`
- Lists and marks: `list`, `num`, `icon`
- Tables and code: `table`, `code`
- Charts and schedules: `bars`, `gantt`
- Layout: `row`, `stack`, `grid`, `frame`
- Diagrams: `box`, `arrow`, `image`

## Keys every component takes

- `id`: a name that `arrow` `from`/`to` points at.
- `w`: width in inches. Usually leave it out; components size themselves. Inside a `frame`, write `w` except on `icon`, `num` and `arrow`. `label` also takes `"fit"` (as wide as its text).
- `h`: height in inches. Never on `row`, `stack`, `grid`, `gantt`, `list`, `icon`, `num`, `arrow`; required on `frame`.
- `x`, `y`: position in inches from the top left of the enclosing `frame`. Only inside a `frame`.
- `raw`: writing outside the defined shapes. Last resort; lint flags it for review.

## Page types

### `page`

A body page: kicker, title, lead, body, conclusion band, source. `type` may be left out. Almost every gallery page is one ([cards.json](../examples/gallery/cards.json)).

```json
{"apiVersion": "slides/v2", "kind": "page",
 "kicker": "効果", "title": "集計を待つ時間が半分になった", "lead": "4 月と 7 月の月の平均を比べた",
 "body": [{"type": "stat", "value": "52", "unit": "%", "label": "待ち時間の削減"}],
 "band": {"text": "人の手を通るのは、最後の確かめだけ", "sub": "夜間の呼び出しもなくなった"},
 "source": "出典: [運用記録](https://example.com/ops)"}
```

Keys: `title` (required), `kicker`, `lead`, `body`, `band` (string or `{"text", "sub"}`), `source`, `speakerNotes`, `authorNotes`, `pageLayout`, `areas`, `background`.

### `cover`

The first page. [cover.json](../examples/gallery/cover.json)

![cover](../examples/gallery/images/cover.webp)

```json
{"apiVersion": "slides/v2", "kind": "page", "type": "cover",
 "kicker": "社内勉強会", "title": "データ基盤の\n見直し", "sub": "取り込みから集計までを 1 つにする", "speaker": "データ基盤チーム"}
```

Keys: `title` (required; `\n` breaks the line, put it between phrases), `kicker` (required), `sub`, `speaker`, `variant` (pattern number in a company template; 1 without one), `speakerNotes`, `authorNotes`, `areas`, `background`.

### `divider`

A chapter divider. [divider.json](../examples/gallery/divider.json)

![divider](../examples/gallery/images/divider.webp)

```json
{"apiVersion": "slides/v2", "kind": "page", "type": "divider", "num": "01", "title": "部品と並べ方", "sub": "文字・カード・数字・表・図"}
```

Keys: `num` (required, a string such as `"01"`), `title` (required), `sub`, `variant`, `speakerNotes`, `authorNotes`, `areas`, `background`.

### `slide`

A free page without a title, for a full-page diagram or statement. [slide.json](../examples/gallery/slide.json), on a dark ground: [dark.json](../examples/gallery/dark.json)

![slide](../examples/gallery/images/slide.webp) ![dark slide](../examples/gallery/images/dark.webp)

```json
{"apiVersion": "slides/v2", "kind": "page", "type": "slide", "bg": "INVERSE", "foot": false,
 "body": [{"type": "text", "text": "{28:**濃い地の型のないページ**}"}]}
```

Keys: `bg` (ground color), `foot` (`false` drops the footer and page number), `body`, `source`, `speakerNotes`, `authorNotes`, `pageLayout`, `areas`, `background`. On a dark `bg`, text without a fill turns white on its own.

### Page layouts and backgrounds

`pageLayout: "image-left"` or `"image-right"` gives half the page to an image placed in `areas.image`; the body flows in the other half. [image_left.json](../examples/gallery/image_left.json)

`background` lays an image under the whole page. With a dark `overlay` (or `"tone": "dark"`), the title, body text without a fill, and footer turn white. [background.json](../examples/gallery/background.json)

![image-left](../examples/gallery/images/image_left.webp) ![background](../examples/gallery/images/background.webp)

```json
{"pageLayout": "image-left",
 "areas": {"image": [{"type": "image", "src": "img/photo.png", "fit": "cover", "alt": "作業の写真"}]}}
```

```json
{"background": {"image": "img/wide.png", "fit": "cover", "overlay": {"color": "INVERSE", "opacity": 0.9}, "tone": "dark"}}
```

`background` keys: `image` (required), `fit` (`cover` or `contain`), `overlay` (`{"color", "opacity"}`), `tone` (`dark` or `light`; decided from the overlay when left out). A theme can name more layouts in `pageLayouts`; `cover` and `divider` take `areas` and `background` but not `pageLayout`.

## Text

### `text`

Paragraphs, bullets and boxed text. [text.json](../examples/gallery/text.json)

![text and label](../examples/gallery/images/text.webp)

```json
{"type": "text", "text": "- 型をそろえる\n- 重複を外す", "fill": "PANEL", "pad": 0.2}
{"type": "text", "text": "**定着**", "shape": "chevron", "fill": "INVERSE", "align": "center"}
```

Keys: `text` (required, markup), `size` (pt), `color`, `bold`, `align` (`left`/`center`/`right`), `valign` (`top`/`middle`/`bottom`), `mono`, `spacing` (line spacing %), `para_gap` (pt between paragraphs), `fill`, `line`, `dash`, `weight` (line width), `pad` (in), `shape` (`rectangle`, `round_rectangle`, `pill`, `ellipse`, `chevron`, `home_plate`, `folded_corner`, `can`; a box with a fill is `round_rectangle` when left out, `pill` rounds the ends by half the short side).

Markup works in `text`, table cells, `source` and list items: `**bold**`, `***accent bold***`, `{32:text}` (32pt), `[name](https://…)`, `[name](#cards)` (link to the page in `cards.json`), `<br>` (break inside a paragraph), `\n` (new paragraph; paragraphs all starting with `- ` become bullets).

### `label`

A small tag or pill: release stage, a command name, a node in a diagram. Same page as `text` above.

```json
{"type": "label", "text": "GA", "w": "fit", "fill": "STAGE_GA", "color": "ON_STAGE"}
```

Keys: `text` (required), `size`, `color`, `bold`, `align`, `mono`, `pad`, `fill`, `shape` (`round_rectangle` default, `rectangle`, `pill`).

## Cards and numbers

### `card`

A heading with text, optionally led by an icon, number or logo. The default building block. [cards.json](../examples/gallery/cards.json), centered choices: [choices.json](../examples/gallery/choices.json), corners: [corners.json](../examples/gallery/corners.json), edges: [edges.json](../examples/gallery/edges.json)

![cards](../examples/gallery/images/cards.webp)

![choices](../examples/gallery/images/choices.webp) ![corners](../examples/gallery/images/corners.webp) ![edges](../examples/gallery/images/edges.webp)

```json
{"type": "card", "icon": "tabler:database", "head": "取り込む", "text": "届いたままの形で残す"}
{"type": "card", "num": 2, "head": "整える", "text": "- 型をそろえる\n- 重複を外す"}
{"type": "card", "head": "今", "items": [["取り込み", "手で回す"], ["確かめ", "目で見る"]]}
```

Keys: `head`, `text` (markup), `items` (`[["heading", "text"], …]` instead of `text`), `icon` (Iconify name), `num`, `image` (logo; same as `image` `src`), `fill`, `line`, `size` (body pt, default 11), `head_size`, `step` (in between `items`), `num_shape` (`ellipse`/`round_rectangle`, for the number), `align` (`left`/`center`), `valign` (`top`/`middle`), `shape` (`round_rectangle` default, `rectangle`, `pill`), `border_left_color` or `border_top_color` (a color bar on that side, such as `ACCENT`; the card becomes `rectangle`, and a `round_rectangle` or `pill` card skips the bar with a warning). Cards side by side keep the same size; set `size`/`head_size` on all of them.

`align` and `valign` work on cards with an `icon`, `num` or `image`, or with a dark fill such as `INVERSE`. Do not combine `align: "center"` and `valign: "middle"`. `step` requires `items` with plain text and a light fill such as `CARD` or `PANEL`.

`upgrade` leaves `raw.edge` and `raw.edge_color` untouched. Use the declarative keys above when authoring new cards.

One deck uses one corner radius: the theme's `cornerRadius` (in, default 0.1; `0` draws every rounded box square). It applies to `round_rectangle` and to filled boxes left without a `shape`, not to `pill`. Titled code windows clamp the radius to half the title-band height so the band and body share a smooth outline. Keep one `shape` among parts of the same level, such as cards in one row or nodes joined by arrows; an enclosure around them may take another shape.

### `stat`

One big number with its unit and what it counts. [stat.json](../examples/gallery/stat.json)

![stat](../examples/gallery/images/stat.webp)

```json
{"type": "row", "items": [
  {"type": "stat", "value": "40", "unit": "%", "label": "減った作業の時間"},
  {"type": "stat", "value": "3", "unit": "部署", "label": "使っている部署", "fill": "PANEL"}]}
```

Keys: `value` (required, a string), `unit` (half the size of the number), `label`, `sub`, `size`, `color`, `fill`, `line`, `align` (`left`/`center`).

## Lists and marks

### `list`

A vertical list led by numbers, icons or logos. [list.json](../examples/gallery/list.json)

![list](../examples/gallery/images/list.webp)

```json
{"type": "list", "items": ["利用者数を数える", {"head": "見出しのある項目", "text": "本文は灰色の補足になる"}, {"icon": "tabler:database", "text": "アイコンも交ぜられる"}]}
{"type": "list", "icon": "tabler:circle-check", "items": ["同じアイコンは list に 1 回だけ書く"]}
```

Keys: `items` (required; markup strings or `{"text", "head", "icon", "num", "image"}`), `icon` (one mark for every item; numbers when left out), `start` (first number), `digits` (zero-pad, `2` gives `09`), `size` (`xsmall`/`small`/`medium`/`large`), `shape` (`ellipse`/`round_rectangle`), `gap` (in), `color` (icon color), `fill` (number circle color).

### `num`

A number mark on its own, for marking places in a diagram. On [dark.json](../examples/gallery/dark.json) and [diagram.json](../examples/gallery/diagram.json).

```json
{"type": "num", "n": "01", "size": "large", "shape": "round_rectangle"}
```

Keys: `n` (required), `size` (`xsmall` legend of arrow numbers, `small` mark in a diagram, `medium` default, `large`), `fill`, `shape`.

### `icon`

An Iconify icon on its own. On [diagram.json](../examples/gallery/diagram.json).

```json
{"type": "icon", "name": "tabler:cloud", "size": 0.4}
```

Keys: `name` (required, such as `tabler:cloud`), `size` (in), `color`. Keep to one icon set per deck.

## Tables and code

### `table`

A comparison table. [table.json](../examples/gallery/table.json), merged cells: [table_merge.json](../examples/gallery/table_merge.json)

![table and code](../examples/gallery/images/table.webp) ![merged table](../examples/gallery/images/table_merge.webp)

```json
{"type": "table", "widths": [1, 2, 2], "first_col": true,
 "rows": [["", "今", "これから"],
          ["取り込み", "手で回す", {"text": "**毎朝の定時に回す**", "fill": "ACCENT_SOFT"}]]}
```

Keys: `rows` (required; cells are markup strings or `{"text", "colspan", "rowspan", "fill", "color", "align", "valign"}`; leave out the cells a span covers, as in HTML), `widths` (column ratios), `header` (`true`/`false` or the number of header rows), `first_col` (column 1 as a header), `zebra`, `align` (per column), `valign`, `borders` (`rows` default, `grid`, `none`), `mono_cols` (1-based), `size`, `row_h`, `fills` (`[[row, col, color], …]`, `"all"` for a whole row or column).

### `code`

Code or a terminal session. Same page as `table` above.

```json
{"type": "code", "text": "cd slides\ndslides lint deck.json", "hot": [2]}
{"type": "code", "title": "ターミナル", "text": "$ dslides --version\n0.1.0"}
```

Keys: `text` (required), `hot` (1-based lines in accent bold), `size`, `title` (draws a terminal window; lines starting with `$ ` are commands, others output).

## Charts and schedules

### `bars`

Bar charts. Vertical for time, `horizontal` for rankings and long names. [bars.json](../examples/gallery/bars.json), scale and ticks: [bars_max.json](../examples/gallery/bars_max.json), series and stacks: [series.json](../examples/gallery/series.json), line and target: [combo.json](../examples/gallery/combo.json)

![bars](../examples/gallery/images/bars.webp) ![bars max](../examples/gallery/images/bars_max.webp)

![series](../examples/gallery/images/series.webp) ![combo](../examples/gallery/images/combo.webp)

```json
{"type": "bars", "items": [["2024", 180], ["2025", 120], ["2026", 60]], "unit": "分", "hot": [3]}
{"type": "bars", "series": ["前年", "計画", "実績"], "unit": "千ドル",
 "items": [["Q1", [237.9, 252.5, 258.1]], ["Q2", [281.7, 289.4, 297.6]]]}
```

Keys: `items` (required; `[["name", number], …]`, or `[["name", [number per series]], …]` with `series`), `unit`, `label` (what the numbers are; leave out when the title says it), `max` (top of the scale, `100` for percentages), `ticks`, `horizontal`, `hot` (1-based bars to highlight; the rest turn gray), `tentative` (estimates drawn dashed; `[bar, series]` with `series`), `line` (`{"values", "unit", "label"}`, a line on its own scale, vertical bars only), `threshold` (`{"value", "label"}`, a target line on the bar scale), `series` (2–4 names; not with `hot`, `line`, `horizontal`), `stack` (stack the series).

### `gantt`

A schedule by month or quarter. [gantt.json](../examples/gallery/gantt.json), without notes, under a chart: [charts.json](../examples/gallery/charts.json)

![gantt](../examples/gallery/images/gantt.webp) ![charts](../examples/gallery/images/charts.webp)

```json
{"type": "gantt", "cols": ["10 月", "11 月", "12 月", "1 月"], "today": 2.5,
 "rows": [{"head": "データ基盤", "bars": [{"from": 1, "to": 2, "text": "設計", "status": "done"}, {"from": 3, "to": 3, "text": "移行", "status": "hot"}], "note": "権限は 11 月に決める"},
          {"head": "使い始め", "marks": [{"at": 4, "text": "開始"}]}]}
```

Keys: `cols` (required, column names), `rows` (required; each `{"head", "bars", "marks", "note"}`), `today` (position of today's line; `1` is the left edge of column 1, `1.5` its middle). Bars: `from`, `to` (columns, required), `text`, `status` (`plan` default, `tbd`, `done`, `hot`). Marks: `at`, `text` (both required).

## Layout

### `row`

Components side by side. `arrows: true` puts arrows between them (steps); `widths` sets the ratios; `valign: "middle"` centers the last row in the space left below it ([choices.json](../examples/gallery/choices.json)).

```json
{"type": "row", "arrows": true, "widths": [1, 1, 2], "items": [{"type": "card", "head": "1"}, {"type": "card", "head": "2"}, {"type": "card", "head": "3"}]}
```

Keys: `items` (required), `gap` (in), `widths`, `arrows`, `valign` (`top`/`middle`).

### `stack`

Components top to bottom inside a `row` cell. Keys: `items` (required), `gap`.

### `grid`

Components in `cols` columns, wrapping to new rows ([dark.json](../examples/gallery/dark.json)). Keys: `items` (required), `cols` (required), `gap`.

### `frame`

Components placed by `x`/`y` for diagrams that `row`, `stack` and `grid` cannot express. [diagram.json](../examples/gallery/diagram.json)

![diagram](../examples/gallery/images/diagram.webp)

```json
{"type": "frame", "h": 2.4, "items": [
  {"type": "box", "x": 0, "y": 0, "w": 3, "h": 2.4, "fill": "PANEL"},
  {"type": "label", "id": "db", "text": "業務のデータベース", "x": 0.4, "y": 0.9, "w": 2.2, "h": 0.6, "fill": "CARD"},
  {"type": "label", "id": "lake", "text": "データレイク", "x": 4.6, "y": 0.9, "w": 2.2, "h": 0.6, "fill": "INVERSE"},
  {"type": "label", "id": "bi", "text": "画面と報告", "x": 8.6, "y": 0.2, "w": 2.2, "h": 0.6},
  {"type": "label", "id": "ml", "text": "予測のモデル", "x": 8.6, "y": 1.6, "w": 2.2, "h": 0.6},
  {"type": "arrow", "from": "db", "to": "lake", "label": "毎晩", "color": "ACCENT"},
  {"type": "arrow", "from": "lake", "to": "bi", "route": "bent"},
  {"type": "arrow", "from": "lake", "to": "ml", "route": "bent", "dash": true}]}
```

Keys: `items` (required), `h` (required). Every child except `arrow` requires `x` and `y`, in inches from the frame's top left. Write `w` too, except on `icon` and `num`, whose sizes come from `size`. Arrows use `from`/`to` instead.

## Diagrams

### `box`

A plain shape: a group outline, a zone behind other parts. On [diagram.json](../examples/gallery/diagram.json).

Keys: `fill`, `line`, `dash`, `weight`, `shape` (same values as `text`).

### `arrow`

A line between two components with an `id`, or between points `[x, y]` in a `frame`. Straight and bent: [arrows.json](../examples/gallery/arrows.json), numbered steps: [arrow_steps.json](../examples/gallery/arrow_steps.json), U-shaped returns: [arrow_return.json](../examples/gallery/arrow_return.json)

![arrows](../examples/gallery/images/arrows.webp)

![arrow steps](../examples/gallery/images/arrow_steps.webp) ![arrow return](../examples/gallery/images/arrow_return.webp)

```json
{"type": "arrow", "from": "split", "to": "right", "route": "bent", "color": "ACCENT"}
{"type": "arrow", "from": "app", "to": "srv", "offset": -0.2, "num": 1, "color": "INVERSE"}
{"type": "arrow", "from": "back.bottom", "to": "plan.bottom", "label": "前提が変わる → 構成案から"}
```

Keys: `from`, `to` (required; `"id"`, `"id.side"` with side `top`/`bottom`/`left`/`right`, or `[x, y]`), `color`, `head` (arrowhead, default on), `dash`, `weight`, `route` (`straight`/`bent`), `label` (markup), `label_side`, `offset` (shift from the box center in inches, for two lines between the same boxes), `num` (number circle on the line; explain it in a `list` below with `size: "xsmall"` and the same `fill`), `depth` (in, for U-shaped arrows whose ends are on the same-facing sides).

### `image`

A picture or logo. In a body ([diagram.json](../examples/gallery/diagram.json)), in a page layout area ([image_left.json](../examples/gallery/image_left.json)), as a card or list mark (`image` key; [cards.json](../examples/gallery/cards.json), [list.json](../examples/gallery/list.json)).

```json
{"type": "image", "src": "img/arch.png", "alt": "全体の構成図", "w": 6, "h": 3.5, "fit": "cover"}
```

Keys: `src` (required; path relative to the page JSON, `asset:<path>` looked up in `--assets` folders, or `https://…` with `w` and `h`), `alt`, `fit` (`contain` default, `cover` fills and crops at the center).

## Component files

A file with `"kind": "component"` holds one component, to render it alone while trying it out. [component.json](../examples/gallery/component.json)

```json
{"apiVersion": "slides/v2", "kind": "component", "type": "card", "icon": "tabler:database", "head": "部品 1 つ", "text": "部品だけを確かめる", "w": 4}
```
