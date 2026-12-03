# open-declarative-office

宣言的に書いたスライドの JSON を、手元の SVG と Google Slides の両方に組むライブラリ。[AI Desk Tools](https://github.com/mats16/ai-desktools) の `build-slides` が使う。

| パッケージ | 中身 |
|---|---|
| `od-slides` | JSON のページ（`slides/v1`）を解いて配置し、SVG・WebP・`index.html` に描くか、Google Slides に組む。CLI は `od-slides` |
| `@od/core` | 公開しない共通の部分（字幅の表、和文の改行、BudouX、色のコントラスト、Python と同じ丸め方） |

`od-docs`（Google Docs）は、あとで足す。

## 今の段階

ai-desktools の Python の実装（`build_slides.py`）と同じ出力を出す TS に移しているところ。解いた形は `fixtures/python/` の見本（Python の出力）と同じになることを確かめる。組む要求と presentations.get の形は、箱を背景と文字の枠のグループにしたので Python と分かれ、期待値は `fixtures/slides/` にある。手元の SVG と Google の差を詰めるのは、その次の段階。進め方は [PORTING.md](PORTING.md)。

## 使い方

```sh
od-slides render deck.json --copyright "© 2026 Example, Inc. All rights reserved." --out render   # p-01.webp …（既定は medium の 800×450、品質 80）
od-slides render deck.json --copyright … --pages 3,5 --base64      # [{"page", "mimeType", "data"}]
od-slides html deck.json --copyright … --out view                  # 1 つの index.html（file:// で開ける）
od-slides serve deck.json --copyright …                            # JSON を直すたびに描き直す
od-slides build <Google Slides の URL> deck.json --copyright …     # 変わったページだけを組む
od-slides thumbnails <Google Slides の URL> --size large --lossless --out img
od-slides schema --brief --v2                                      # 色を使い方の名前で書く slides/v2 の早見表
```

全部のコマンドは `od-slides` を引数なしで動かすと出る。Google のトークンは `GOOGLE_OAUTH_ACCESS_TOKEN`、なければ `GOOGLE_APPLICATION_CREDENTIALS` か gcloud の ADC から取る。

## 開発

Bun 1.2.20 を使う（`.bun-version` と `packageManager` に固定）。ビューアーの生成結果は Bun のバージョンで変わるため、生成とテストには同じバージョンを使う。

Node でライブラリを使う前に `bun run build:npm` を実行する。Bun は TypeScript の入口を直接使い、Node は生成した `packages/slides/dist/index.js` を使う。

```sh
bun install
bun test
bunx tsc --noEmit -p .
python3 tools/export_python.py <ai-desktools の checkout>   # Python の見本を作り直す（export_spec.py・export_google.py・export_template.py も同じ）
bun run build:bin   # 単体バイナリ dist/od-slides（Node も Bun も要らない）
bun run build:npm   # Node 向けの CLI とライブラリ
bun run test:node   # Node から公開入口を読み込んでデッキを組む
OD_LIVE_FOLDER=<Drive のフォルダの ID> bun test packages/slides/test/live.test.ts   # 本物の Google で組む（渡したときだけ。docs/live-check.md）
```
