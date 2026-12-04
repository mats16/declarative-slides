# 行の決定と描画データを共通にする（#6）

手元の描画（CLI の画像・ブラウザー・`index.html`・`compare`）は、どれも同じ行・ベースライン・書体で描く。行は書体のファイルの字幅で 1 か所（`packages/slides/src/scene.ts`）が決め、形式ごとに折り返さない。

## 構成

```
design（spec/・deck.ts・theme.ts）  →  presentations.get の形（localJson）  →  scene（scene.ts）  →  encoder（svg.ts）
        └─ Google への要求                                                      行・ベースライン・字の書体と幅      SVG
```

- design: JSON のページを配置し、Google への要求と、それを presentations.get の形にしたもの（`presentationOf`）を作る。要素の位置・大きさ、和文の文節で入れる改行（`\v`）、矢印の札の置き場所などはここで決まり、Google と手元の両方が同じ値を使う。
- scene: presentations.get の形の文字から、行・ベースライン・字ごとの書体と幅を決める（`layoutText`）。表の行の高さも同じ行で決める。
- encoder: scene の結果を SVG に書くだけ。CLI は resvg で画像にし、ブラウザー（`createRenderer`・`index.html`）は同じ SVG を描く。

決めたこと:

- 手元の描画のために Google への要求は変えない。Google は要求の改行（`\v`）のほかを自分で折り返すので、scene は Google と同じ字幅（Google Fonts の同じ書体）と同じ折り返しの決まりで行を決め、Google と同じ行にする。すべての行を明示の改行で送る形は、今は取らない（2026-12-04 から Python との一致は理由にしない。取るなら、組んであるデッキが次の build で全ページを作り直すことになる）。
- デザインの選び方は今のテーマの選び方（`deck.json` の `theme`、テンプレートの目印）のまま。デッキに `design` の ID は足さず、schema も変えない。scene は内部の型で、JSON に書かない。デザインを足すときは、design の層が presentations.get の形を作れば、形式ごとの描画は書かなくてよい。

## 書体

- 字幅・ascent・descent は渡した書体のファイル（`fetchFonts` が取る Google Fonts の TTF）から読む（`@od/core/font` の `readFont`。cmap の format 4・12、hmtx、hhea）。Noto Sans JP は upem 1000、ascent 1160、descent 288。書体のファイルがないとき（組む段階の見積もり）の字幅は `@od/core/fonts.gen.ts` の表で、テーマの `font`・`mono` に書ける書体ごとに、ファイルの値を 2 桁（等幅は 3 桁）に丸めたもの（`packages/slides/tools/gen_fonts.ts` が作る）。
- 書体（書体の名前と太さ）がなければ止める（`checkFonts`。ブラウザーでは「書体がない」の印）。代わりの書体では描かない。
- 字がその書体になければ、渡したほかの書体で字を持つものを名指しして描く（例: Cascadia Mono の中の和文は Noto Sans JP）。同じ太さを優先し、なければ選んだ書体の太さで計測・描画する。resvg・ブラウザーが勝手に選ぶ書体に任せない。どの書体にもない字（絵文字など）は警告を出す。
- 書体を渡さないとき（`createRenderer()` を書体なしで使う下書き）は、字幅の見積もりで行を決める。ブラウザーに WOFF・WOFF2 を渡す場合は、元の TTF・OTF から読んだ `metrics` も渡す。省くと警告を出し、見積もりで描く。

## 行の高さとベースライン

行の高さは字の大きさ × 1.2 × 行間。ベースラインは、書体の ascent・descent の箱を字の大きさ × 1.2 に縮めて置き、字の大きさの 2% 上げた位置（Noto Sans JP では行の上から字の大きさの 0.94 倍）。`fixtures/compare` の Google の画像と比べて、違う画素がいちばん少ない値を選んだ（medium の 39 ページの合計）。

行間が 100% より大きいとき、増えた分は行の下に足す（ベースラインは行間によらない）。前は上下に半分ずつ配っていて、行間 125% の 11 pt の段落で字が 1.7〜2.1 pt 下にずれていた。large の 41 ページで比べて決めた（[compare.md](compare.md) の「どの大きさで合わせるか」。2% の値も large で振り直し、0.01〜0.04 の中で 0.02 がいちばん差が少なかった）。下の表は、行間の配り方を変える前に medium で測った値。

| 行の高さ / ベースライン（行の上から） | 0.90 | 0.94 | 0.98 |
|---|---|---|---|
| 1.15 | 0.817 | 0.799 | 0.836 |
| 1.20 | 0.821 | **0.799** | 0.831（今までの値） |
| 1.25 | 0.831 | 0.812 | 0.838 |
| 1.30 | 0.844 | 0.826 | 0.849 |

## 字の左右の余白（2026-12-03、large の画像で測った）

文字の枠と表のセルの字の左右の余白は、API の値の 7.2 pt（0.1 in）でなく 6.79 pt にする（`scene.ts` の `TEXT_X`）。上下の余白は 7.2 pt のまま。

- 測り方: 字の行ごとに、Google の画像と手元の画像を 0.05 画素刻みでずらし、差の二乗の和がいちばん小さいずれを取った（parity の 509 行）。large の画素で、左ぞろえの字は手元が +0.67、中央ぞろえは −0.18、右ぞろえは −0.95 ずれていた。字の大きさ（9〜88 pt）と表のセルかどうかによらない。中央を挟んで左右が対称なので、左右の余白が片側 0.4〜0.5 pt 違う（中央の −0.18 と、図形の縁の −0.3 前後は、Google の画像全体の位置のずれ。字の側では直さない）。
- 振った値（6 つの見本の large の合計）: 7.2 は 27.67%、7.0 は 26.85%、6.9 は 24.83%、6.85 は 23.72%、6.82 は 23.18%、6.8 は 23.09%、**6.79 は 23.05%**、6.78 は 23.07%、6.77 は 23.25%、6.75 は 23.62%、6.7 は 24.87%、6.6 は 27.01%、6.5 は 27.99%。
- 行の切れ目は変えない。余白を狭めて広がった幅（2 × 0.41 pt）は、行に収める余裕（`FIT`）から引く。もとの「Google は 0.5 pt はみ出しても収め、1.0 pt で送る」は、7.2 pt の余白で測った値で、余白が 0.41 pt ずつ狭ければ、はみ出しの 0.5〜1.0 pt は、ほぼ枠の中に収まるかどうかにあたる。
- small・medium: medium は 71 ページが減り、増えたページはない。small は 29 ページが 0.14% 以内で増えた。small の Google の画像は 1 画素が 2.4 pt で、ずらして合う位置を測ると、7.2 でも 6.79 でも 0 だった（字を画素にそろえて縮めている見込み）。合わせ込みは large で決める。

## 表・箇条書き・円柱（large の画像で測った）

- 表の行: Google は描くときに行を字に合わせて伸ばす（API の `rowHeight`・`minRowHeight` は伸ばす前の値）。行の高さは、最小の高さと「字の行の高さ + 14.4 pt」の大きい方（セルの上下の余白が 7.2 pt ずつ）。字のないセルも 14 pt の 1 行として数える。10・11・12 pt の行と空のセルの行で、Google の行の高さ（26.4・27.6・28.8・31.2 pt）と同じ。左右の余白は、文字の枠と同じ値（下の「字の左右の余白」）。
- 表のセルの字の高さ: Google は、セルの最後の行の行間で増えた分（字の大きさ × 1.2 × (行間 − 1)）を数えない。行の高さにも、上下の寄せ（中央・下）にも数えない（`scene.ts` の `layoutText` の `cell`）。文字の枠では数える。2026-12-04、`compare --text` の行の比較で、11 pt・行間 120% の箇条書き 2 行のセルの行が手元だけ 2.64 pt 高く、その下の行の字が 2.5〜2.9 pt 下にずれていた（parity p10・samples p10）。large で振った値（6 つの見本の合計。除く量を増分の何倍にするか）: 0 は 23.05%、0.5 は 22.36%（行の高さだけ）、0.75 は 22.35%、**1 は 22.34%**、1.25 は 22.35%。文字の枠でも除くと 22.83% に増え、中央ぞろえの段落が 1.5〜3.8 pt 上にずれた。行の高さだけで除くと、中央ぞろえのセルの字が 1.5 pt 上にずれた（parity p10 の箇条書き）。
- 箇条書きの印: Google の黒丸は、直径が字の 0.44 倍、中心が `indentFirstLine` から字の 0.32 倍左、ベースラインから字の 0.3 倍上にある。つまり黒丸の左端が本文の左端に来る（組む側の字下げの意図どおり）。書体の「●」ではなく円で描く。
- 円柱（CAN）: Google はふたを暗くせず、ふたの楕円の線だけを引く。

## 3 つの経路の行

- CLI とブラウザー: 同じ scene と同じ字幅なので、同じ SVG になる。`index.html` は使う字の字幅だけを JSON に埋め込み、ブラウザーの中でも同じ行を決める（`scene.test.ts` が parity・samples の全ページで、CLI・書体を渡した `createRenderer`・`index.html` の字幅の 3 つが同じ SVG を描くことを見る）。
- Google: parity・samples で手元が折り返す段落（parity p3・p5・p19・p20、samples p3・p7）を Google の画像と目で比べ、同じ行だった。`scene.test.ts` がその行を固定する。
- ブラウザーの実際の幅: SVG の行に engine の幅（`data-od-w`）を書き、`compare --browser` が Chrome の幅との差がいちばん大きい行を `drift` に出す。parity では 0.04 pt 以下、samples では書式が混ざる 1 行（p3）だけ Chrome が 0.97 pt 狭い（kern を入れる前は、どちらも 0.6〜2.3 pt 狭かった）。
- Chrome は既定で続く約物（「）、」「）。」）を字の半分詰める（`text-spacing-trim`）。Google は詰めないので、ビューアーと compare のページでは詰めを止める。止めないと、約物が続く行で 6 pt ずれた。

## アプリに組み込む（webview）

アプリは `dslides/browser` と `dslides/viewer` だけを読む。CLI の `index.html` と同じ `createRenderer`・`mountViewer` で描く。ブラウザー向けのまとめには、Google の認証と API、ファイルの読み書き、画像の wasm（resvg・WebP）、lint を入れない（`browser.test.ts` が見る）。lint は CLI だけが行う。人がアプリの中で JSON を組むことはないため。

```ts
import { compileDeck, createRenderer } from "dslides/browser";
import { mountViewer } from "dslides/viewer";

const files = { "img/logo.png": bytes };  // ページの JSON・手元の画像・テーマ・テンプレート・asset。ホストのファイルは読まない
const c = await compileDeck(deckJson, { copyright: "© …", theme: "navy", files });
const renderer = createRenderer({ fonts, resolveImage: (ref) => (ref.startsWith("/") ? `app-asset://${ref}` : null) });
const viewer = mountViewer(root, c.presentation!, { renderer, diagnostics: c.diagnostics, onDiagnostics: (page, ds) => … });
// JSON を直したら組み直して渡す。中身の変わらないページは描き直さない
const next = await compileDeck(edited, { … });
if (next.presentation) viewer.update(next.presentation, next.diagnostics);
```

- `compileDeck` は組めない JSON で例外を投げず、`presentation: null` と `json/spec` の指摘を返す。組むときの警告は `json/build`。どちらも元の JSON の場所（`path` は JSON Pointer、`file` はページを読んだパス。仮想ファイルは正規化したキー、ディスクは読込時の絶対パス）を持つ。
- ブラウザーでは `files` に渡したものしか読まない（相対のパスは `/` から解く）。`#host`（`package.json` の `imports`）が、まとめるときに `host.ts` を `host-browser.ts` に替える。
- ID はページごとに振り直す（3 ページ目は `p3`、その要素は `p3_1`…）。ほかのページを直しても ID と SVG は変わらず、`createRenderer` は同じ中身のページを描き直さずに前の結果を返す。`viewer.update` は、見ているページの SVG が同じなら差し替えない。
- SVG のページと要素は `data-od-id` と `data-od-path`（元の JSON の JSON Pointer）を持ち、ファイルから読んだページは `data-od-file` も持つ。手元の画像の参照は `@IMG<番号>` でなくそのパスなので、`resolveImage` はパスから独自の scheme の URL を返せる。返した URL は CSP の `img-src` に足す。
- 描いてから分かること（描けなかったもの、使えない書体、行の幅の差）は、`onDiagnostics` に `layout/render`・`layout/font-missing`・`layout/width-drift` の指摘として渡す。

## 禁則・kern・行に収める余裕（#18）

parity p19・p20 を Google で組み、手元と行を比べて決めた。

- 禁則: 行頭に句読点・閉じ括弧を置かず、行末に開き括弧を置かない（前の字ごと次の行へ送る）。Google は小書きのかな（ッ・ュ・ォ など）と長音（ー）も行頭に置かない（Chrome の既定より厳しい）ので、engine も置かない（`scene.ts` の `NO_START`）。組む側（`@od/core/text`）は文節の切れ目に改行を入れるので、Google が行の中で折り返すのは、行より長い語（長いカタカナの語、英字だけの段落）の中だけ。
- kern: 字幅に、書体の GPOS の kern（pair 調整）を足す（`@od/core/font` の `gposKern`）。同じ書式・同じ書体の続く字だけを詰め、行の終わりの字は次の行の字と詰めない。Noto Sans JP では「Tableau, AWS, and Azure keep WAVE」が 1.1% 狭くなる。かなの組（「スペ」など）も詰める。
- 行に収める余裕（2026-12-04 に測り直した）: Google は、行に収めるかを決めるとき kern を書体の値の 0.83 倍だけ数え、その幅が箱（余白 7.2 pt）を 0.89 pt 超えるまで収める（`scene.ts` の `KERN_FIT`・`FIT`）。描く幅は書体の kern のまま（描く側が字を詰める）。
  - 測り方: 1 行の文字（英字の短い語・長い文、カタカナの短い語・長い語）を、engine の幅（kern あり）より o pt 狭い枠に置いた 396 枠（`packages/slides/tools/gen_fit.ts`、`fixtures/fit`。Noto Sans JP と Cascadia Mono、普通と太字、10・14・24 pt、o は −1.25〜+1.25 pt を 0.25 pt 刻み）を Google で組み、送った o を見た。
  - 分かったこと: 等幅（kern がない）は字の大きさ・太さによらず o = 0 で収め +0.25 で送る。Noto Sans JP は、kern の和が大きい行ほど早く送る（kern −5 pt の 24 pt の英文は o = −0.5 で送る）。kern を除いた幅でも、幅に比例する差でも揃わず、kern を数える倍率で揃う。
  - 振った値（Google と送るかが違う枠の数）: 前の値（kern 1 倍・0.75 pt）は 27、kern 1 倍は 25、0.7 倍は 14、0.75 倍は 12、0.8 倍は 9、**0.81〜0.85 倍は 8〜9**、0.9 倍は 10。太さで分けて振っても同じ値（普通 0.84、太字 0.85）。字の幅を格子（0.01〜1 pt）に丸める模型は、どれも 11〜139 枠違った。
  - 残る差: 行の切れ目から 0.3 pt 以内の枠は、3 枠に 1 枠ほど Google と違う（[compare.md](compare.md) の「差分テストの見本」）。模型の残りの差（396 枠のうち 8 枠）と同じ大きさで、Google の字幅を正確に知らなければ詰められない。
- 行より長い語: Google は、行より長い英字の語を前の語の後ろで字で切らず、次の行の頭に置いてから、そこでも入らない分だけ字で切る（CSS の `overflow-wrap: break-word` と同じ。`scene.ts` の `wrap` の `brk`）。
- 通貨の記号: Google は「¥」などと続く数字の間で切らない（UAX #14 の PR × NU）。engine は通貨の記号を行末に置かない（`NO_END`）。
- 等幅の太字: Google は Cascadia Mono の太字を普通の太さで描く（`fixtures/fit` の 10〜24 pt、parity p8 の赤の行）。engine も普通の太さで測って描く（`scene.ts` の `NO_BOLD`）。

## 矢印の自動の配置

番号の丸と札（`spec/page.ts` の `marks`）と U 字の深さ（`uTurn`）は spec が決め、Google と手元で同じ位置になる（parity p18 の Google の画像）。両方が同じに崩れても compare の差に出ないので、`engine.test.ts` が p18 の置き場所と、よけきれない配置（`fixtures/parity/ng/arrows.json`）の警告を固定する。

## index.html の書体

使う字（デッキの JSON の字と箇条書きの印）だけの WOFF2 を埋め込む（`@od/core/subset`）。字形の番号は変えず、使わない字形の中身だけを空にする。GSUB の置き換えの先（縦書き・異体字・合字）と複合の字形の部品は残す。表は変換せず、まとめて Brotli で縮める（node の `zlib`）。

| 見本 | 書体（TTF） | 埋め込んだ WOFF2 | index.html |
|---|---|---|---|
| parity（17 ページ、464 字） | Noto Sans JP 5,570 KB・5,565 KB、Cascadia Mono 384 KB・386 KB | 154 KB・157 KB・124 KB・124 KB | 17.4 MB → 1.91 MB |
| samples（22 ページ、483 字） | 同じ | 157 KB・160 KB・124 KB・124 KB | 1.87 MB |

- 絞る前後の描画: Chrome で parity の 17 ページを、書体を丸ごと埋め込んだものと絞ったもので撮り、画素がすべて同じだった（2026-12-03、Chrome 158、macOS）。resvg でも同じ画素になることを `scene.test.ts` が見る。
- 利用許諾: Noto Sans JP・Noto Sans Mono は SIL OFL 1.1。Noto Sans JP の予約名は「Source」で、書体の名前（Noto Sans JP）に含まないので、名前を保ったまま字を絞れる。Cascadia Mono も OFL だが、Microsoft は「Cascadia Code」を予約名にしているので、字を絞らず中身を変えないまま WOFF2 にする（形式を変えるだけなら名前を保てる。OFL-FAQ）。字を絞るのは名前が Noto Sans・Noto Serif の書体だけ（html.ts の shortcut）。ほかのテーマの書体は、許諾を読んでから足す。
- 太さ: 書体は名前と太さ（400・700）ごとに 1 つずつ埋め込み、SVG の `font-weight` と同じ組を使う。

## テンプレートの装飾

`dslides template save <テンプレート> --out <フォルダ>`（`saveTemplate`）が、Google のテンプレートの masters・layouts を `pages.json` に、装飾の画像を `img-N.png` などに保存する。画像の一時 URL は残さない。`--template <フォルダ>`（`LoadOpts.template`）を付けて組むと、そのテンプレートの masters・layouts と ID で組み、表紙・扉のレイアウトの写真や図形も手元で描く。テンプレートにテーマの目印があれば、そのテーマで組む（違うテーマを指定すると止める）。`pages.json` の画像はフォルダの中の `img-N.png`・`jpg`・`gif` しか読まない。

組み込みのテーマ（navy・white・blue）は白紙の pptx から作るので装飾がなく、`--template` なしで同じに描ける。会社のテンプレートの表紙・扉の Google の画像との比べは、そのテンプレートで live の見本を組んだときに `fixtures/compare` に足す。
