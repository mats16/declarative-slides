# open-declarative-office

宣言的に書いたスライドの JSON を、手元の SVG と Google Slides の両方に組むライブラリ。[AI Desk Tools](https://github.com/mats16/ai-desktools) の `build-slides` が使う。markdown の文書（`doc.md`）を Google Docs に組む `d2docs` もある。

| パッケージ | 中身 |
|---|---|
| `d2slides` | JSON のページ（`slides/v1`）を解いて配置し、SVG・WebP・`index.html` に描くか、Google Slides に組む。CLI は `d2slides` |
| `d2docs` | `doc.md`（markdown）を Google Docs に組み、組んだ文書を点検して doc.md と照らす。CLI は `d2docs`。npm にはまだ公開しない（[packages/docs/README.md](packages/docs/README.md)） |
| `@od/core` | 公開しない共通の部分（字幅の表、和文の改行、BudouX、色のコントラスト、表記の決まり、Python と同じ丸め方） |

手元の描画は、書体のファイルの字幅で行を決めてから描く（CLI・ブラウザー・`index.html` で同じ行）。仕組みと測った値は [docs/rendering.md](docs/rendering.md)。

## 今の段階

ai-desktools の Python の実装（`build_slides.py`）と同じ出力を出す TS に移しているところ。解いた形は `fixtures/python/` の見本（Python の出力）と同じになることを確かめる。組む要求と presentations.get の形は、箱を背景と文字の枠のグループにしたので Python と分かれ、期待値は `fixtures/slides/` にある。手元の SVG と Google の差を詰めるのは、その次の段階。進め方は [PORTING.md](PORTING.md)。

## 入れ方

現在は [GitHub Releases](https://github.com/mats16/open-declarative-office/releases) の単体バイナリを使う。macOS arm64・Linux x64・arm64 向けで、Node も Bun も要らない（[macOS でのダウンロード](docs/release.md#macos-でのダウンロード)）。

PyPI への公開は、同梱物の許諾の作業（#38）と初回の設定が済んでから始める。**以下は最初の PyPI 公開後に使えるコマンド**：

```sh
uvx d2slides --version            # uv がある環境（PyPI の wheel。中身は Node も Bun も要らない単体バイナリ）
pip install d2slides              # pip しかない環境（pipx run d2slides でもよい）
```

PyPI の wheel は macOS arm64・Linux x64・arm64（glibc）向け。rc は TestPyPI に出す予定で、公開後は `uvx --default-index https://test.pypi.org/simple/ --from d2slides==<版> d2slides` で使える（[公開手順](docs/release.md)）。

## 使い方

```sh
d2slides lint deck.json --copyright "© 2026 Example, Inc. All rights reserved."   # 点検（JSON・配置。--presentation <URL> で保存したデッキも。docs/lint.md）
d2slides render deck.json --copyright … --out render              # p-01.webp …（既定は medium の 800×450、品質 80）
d2slides render deck.json --copyright … --pages 3,5 --base64      # [{"page", "mimeType", "data"}]
d2slides html deck.json --copyright … --out view                  # 1 つの index.html（file:// で開ける。書体は使う字だけの WOFF2）
d2slides template save <テンプレートの URL> --out tpl                # masters・layouts と装飾の画像を保存する
d2slides render deck.json --copyright … --template tpl --out render  # 保存したテンプレートで、表紙・扉の装飾まで手元で描く
d2slides serve deck.json --copyright …                            # JSON を直すたびに描き直す
d2slides build <Google Slides の URL> deck.json --copyright …     # 変わったページだけを組む
d2slides thumbnails <Google Slides の URL> --size large --lossless --out img
d2slides compare deck.json --presentation <Google Slides の URL> --copyright … --out cmp   # Google の画像の大きさで手元を描いて比べる（cmp/google に保存）
d2slides compare deck.json --google cmp/google/medium --copyright … --out cmp             # 保存した画像で比べ直す（Google を呼ばない）
d2slides schema --brief --v2                                      # 色を使い方の名前で書く slides/v2 の早見表
```

ライブラリからは、JSON のファイルのパスか JSON の値をそのまま渡すと、1 つで開ける `index.html` の中身が返る（書体・画像・lint の結果を埋め込む。値で渡したときは、中のパスと `assetsDirs` をカレントディレクトリから解く）。

```ts
import { htmlSlides } from "d2slides";
const html = await htmlSlides("deck.json", { copyright: "© 2026 Example, Inc." });
const html2 = await htmlSlides({ apiVersion: "slides/v1", kind: "page", title: "見出し", body: [] });
```

ビューアーは、ページの左下に重ねた操作（前へ・ページ番号・次へ・⋮ のメニュー）を、マウスがその上にあるときだけ見せる。キーは ← →・Home・End（ページ）、N（ノート）、L（レーザーポインター）、Shift+L（ペン。ペンの間はパネルにペンと消しゴムが出て、ペンを押すと赤・黒・青・緑から色を選べる）、E（書いた線を消す。ページを替えても消える）、C（点検）、F（全画面）、Esc（レーザー・ペンを止める）。`#p12` でそのページを開く。

タイトルの位置や本文の領域、フッターの位置はテーマの `pageLayouts`・`footer` で変え、ページは `pageLayout` で版面を選ぶ（組み込みは `page`・`image-left`・`image-right` と、表紙の `cover`・扉の `section`）。表紙や扉の装飾の画像は、版面の領域（`areas`）か、ページの背景（`background`。半透明の色を `overlay` で重ねる）に置き、画像は `"fit": "cover"` で枠を埋めて中央で切れる。書き方と見本は [docs/slides-layouts.md](docs/slides-layouts.md) と `fixtures/parity/deck_layouts.json`。

全部のコマンドは `d2slides` を引数なしで動かすと出る。Google のトークンは `GOOGLE_OAUTH_ACCESS_TOKEN`、なければ `GOOGLE_APPLICATION_CREDENTIALS` か gcloud の ADC から取る。

AI エージェント（Claude Code など）にスライドを組ませるときは、利用者向けのスキル [skills/declarative-slides](skills/declarative-slides/SKILL.md) を入れる（JSON を書き、lint と WebP で確かめ、頼まれたら Google Slides に公開する）。

## 開発

Bun 1.4.5 を使う（`.bun-version` と `packageManager` に固定）。ビューアーの生成結果は Bun のバージョンで変わるため、生成とテストには同じバージョンを使う。

Bun は TypeScript の入口を直接使う。Node 向けの公開パッケージは `bun run build:npm` で `dist/npm` に組む。リリースの手順と出すものは [docs/release.md](docs/release.md)。

```sh
bun install
bun test
bunx tsc --noEmit -p .
python3 tools/export_python.py <ai-desktools の checkout>   # Python の見本を作り直す（export_spec.py・export_google.py・export_template.py も同じ）
bun run build:bin   # 単体バイナリ dist/d2slides（Node も Bun も要らない）。sh tools/smoke_bin.sh dist/d2slides で動かす
bun run build:npm   # 公開する npm パッケージ dist/npm（依存と @od/core をまとめた JS、型、wasm・テーマ）
bun run test:node   # dist/npm を pack した tarball を空のフォルダに入れ、Node・npx・bunx で動かす
OD_LIVE_FOLDER=<Drive のフォルダの ID> bun test packages/slides/test/live.test.ts   # 本物の Google で組む（渡したときだけ。docs/live-check.md）
OD_UPDATE_COMPARE=1 bun test packages/slides/test/compare.test.ts   # 描画を直して Google との差が減ったら、期待値を書き直す（docs/compare.md）
```
