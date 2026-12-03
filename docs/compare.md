# 手元の描画と Google の画像を比べる（#5）

`compare` は、Google が描いたページの画像の幅・高さのまま手元の SVG を描き、拡大縮小しないで画素を比べる。形（要素の位置と大きさ）は presentations.get と手元の JSON を pt で比べる。許容値はどちらもページの幅・高さに対する割合（既定 0.25%。960 pt のページで 2.4 pt、medium の 800 px で 2 px）。

## 使い方

```sh
B=(--copyright "© Example" --company Example --assets fixtures/assets)
# Google から画像と形を取って比べる。cmp/google/medium に保存し、デッキのリビジョンが同じなら次は取り直さない
od-slides compare fixtures/parity/deck.json --presentation <デッキ> --size medium --out cmp "${B[@]}"
# 保存したもの（thumbnails --out の p-NN.png・p-NN.webp と、あれば presentation.json）で比べ直す。Google を呼ばない
od-slides compare fixtures/parity/deck.json --google fixtures/compare/parity/medium --out cmp "${B[@]}"
# headless の Chrome でも同じ SVG を描いて並べる
od-slides compare … --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
```

標準出力はページごとの `pixels`（違う画素の割合。`local` は resvg、`browser` は Chrome）と `structure`（形の差）。`--browser` を付けると、Chrome が描いた行の幅と engine が決めた行の幅の差がいちばん大きい行も `drift`（pt）に出す。`--out` には、Google・手元・（ブラウザー）・差（Google を薄くして、違う画素を赤）を横に並べた `compare-p-NN.webp` を書く。参照画像の `p-NN.webp` と名前を分けるので、同じフォルダを渡しても参照を上書きしない。

ライブラリからは `googleReference(pid, { size, out })` か `readReference(dir)` で比べる相手を作り、`compare(presentationOf(loaded), ref, { fonts, resolveImage })` に渡す。`build` → `googleReference` → `compare` が Google を呼ぶ流れ、`readReference` → `compare` が Google を呼ばない流れ。

キャッシュはデッキ・リビジョン・大きさが同じときだけ使い、不足したページだけを取得する。閲覧権限で Slides の `revisionId` が返らない場合は、Drive の `version` を使う。一部のページだけを取り直す場合も、以前の版の画像は残さない。取得中に版が変わったときや版を確認できないときは、保存せずに止める。同じ保存先への取得は順番に実行する。保存済み画像は、同じページの PNG と WebP があれば lossless の PNG を優先し、指定したページが欠けていれば止める。

閲覧者のアクセストークンで版を確認するには、Slides の読み取り権限に加えて `https://www.googleapis.com/auth/drive.metadata.readonly`（またはこれを含む Drive の権限）が必要。`presentations.readonly` だけでは Drive の版を読めない。通常の ADC の設定手順は Drive の権限も含んでいる。

`--presentation` は対象デッキにテーマの目印があれば継承し、原稿に書いたテーマと違えば止める。目印がなければ原稿のテーマ（省略時は navy）で組む。`--google` も原稿のテーマで組むので、白や青の参照画像を使うときは原稿にも同じテーマを書く。

## 何を見るか

- 画素: 手元の画素が Google の画像の許容値の距離の中に同じ色（各色の差が 24 以下）を持たない、またはその逆の画素を数える。縁の 1 画素のずれは数えない。`small` は大きな配置の差、改行は `medium` 以上で見る。
- 形: 生成された要素はページの ID からの採番差で対応づけ、要素が消えても採番の穴を残す。別のページの変更でデッキ全体の連番がずれても対応は変わらない。後から採番されるフッターなどは、対応がまだなく、同じ種類・位置・大きさの相手が許容値内で双方一意に見つかる場合だけ対応づける。曖昧なものは片側だけの要素として出す。独自の ID はそのまま照合し、ページ番号の placeholder は別に扱う。表は列の幅と行の高さの和で比べる。`cause` は直す場所で、`google` は Google の挙動への合わせ込み（受け継いだ placeholder・ページ番号、Google だけにある要素）、`engine` は共通の engine（表の行の高さ）。
- はみ出し: 両方の出力が同じように崩れても差には出ないので、ページからはみ出す要素は出力ごとに出す（`off-page`）。重なり・切れは lint の layout の層で見る（[lint.md](lint.md)）。

## 全見本の期待値

`fixtures/compare/` に、次の見本の Google の画像（small・medium・large、lossless の PNG）と形（`medium/presentation.json`。画像の一時 URL は消してある）を置いた。`packages/slides/test/compare.test.ts` が Google を呼ばずに全ページを比べ、`fixtures/compare/expected.json` の値と照らす。

| 名前 | 組んだもの | テンプレート |
|---|---|---|
| `parity` | `fixtures/parity/deck.json`（20 ページ） | `template navy --from-base` |
| `samples` | `fixtures/samples/deck.json`（22 ページ） | `template navy --from-base` |
| `parity-white`・`parity-blue` | `fixtures/parity/deck_themes.json`（8 ページ。テーマを書かない） | `template white --from-base`・`template blue --from-base` |
| `parity-layouts` | `fixtures/parity/deck_layouts.json`（10 ページ。版面・フッター・領域・背景・画像の fit。テーマは `fixtures/parity/themes/layouts.json`） | `template layouts --from-base`。2026-12-03 に組んだ |
| `parity-template` | `fixtures/parity/deck_template.json`（表紙・扉 2 つずつと本文 1 ページ） | 装飾のある会社のテンプレート（white）。`template save` で `parity-template/tpl` に保存し、そのテーマのファイル（`white.json`）も置いた |

2026-12-03 に、箱の背景と文字の枠をグループにした今の構造（[slides-text-shape-grouping.md](slides-text-shape-grouping.md)）で 5 つとも組み直し、3 つの大きさを取り直した。前の構造と画像が変わったのは、円柱のあるページ（parity p4・p14〜16、white・blue p4）と矢羽根（CHEVRON・HOME_PLATE）のある samples p3 だけだった。前は字をこれらの図形の中に書いていて、Google は字を図形ごとの文字の枠（円柱ならふたの下）に置いていた。今は字を重ねた四角の枠に書くので、手元と同じ位置になる。ほかのページはファイルまで同じ。

- 違う画素の割合が、ページ・大きさごとの期待値 + 0.2% を超えたら落ちる。描画を直して減ったら `OD_UPDATE_COMPARE=1 bun test packages/slides/test/compare.test.ts` で数を書き直す（`notes` は残る）。
- 形の差は、期待値と同じでなければ落ちる（減っても落ちるので、直したら書き直す）。
- `notes` に、目で見た差を直す場所（`svg`・`google`・`engine`）ごとに書いた。全ページ・見本全体に共通するものは最上位の `notes`。

測った値（違う画素の割合）:

| 見本 | small | medium | large |
|---|---|---|---|
| parity（20 ページ） | 0.48–10.72%（中央 3.33%） | 0.53–3.07%（中央 1.60%） | 0.08–0.70%（中央 0.35%） |
| samples（22 ページ） | 0.20–9.80%（中央 2.40%） | 0.26–3.08%（中央 1.50%） | 0.05–0.71%（中央 0.32%） |
| parity-white（8 ページ） | 0.92–7.72%（中央 3.35%） | 0.55–3.01%（中央 1.61%） | 0.08–0.48%（中央 0.42%） |
| parity-blue（8 ページ） | 0.60–5.66%（中央 2.83%） | 0.25–1.59%（中央 1.28%） | 0.08–0.51%（中央 0.33%） |
| parity-template（5 ページ） | 0.46–1.01%（中央 0.51%） | 0.29–1.40%（中央 0.46%） | 0.06–0.40%（中央 0.08%） |
| parity-layouts（10 ページ） | 0.75–5.21%（中央 2.96%） | 0.49–2.14%（中央 1.14%） | 0.09–0.53%（中央 0.21%） |

（2026-12-03 に、字の左右の余白を large に合わせたあとの値（[rendering.md](rendering.md) の「字の左右の余白」）。large の合計は 6 つの見本で 27.67% → 23.05%、medium は 116.24% → 108.90%。small は 243.28% → 245.38% で、29 ページが 0.14% 以内で増えた。その前に、表の行の伸び・箇条書きの印・円柱のふた・行間の配り方を large に合わせた）

## どの大きさで合わせるか

描画の合わせ込みは large（1600×900）で見る。medium（800×450）の差の大半は、手元の描画では直せない Google の縮小の癖だった（2026-12-03、parity・white・blue・template の 41 ページ。許容値はどちらもページの 0.25%）。

| 比べたもの | 違う画素の割合（中央） |
|---|---|
| Google medium と手元 medium | 1.82% |
| Google medium と、Google large を半分に縮めたもの | 1.27% |
| 手元 medium と、手元 large を半分に縮めたもの | 0.33% |
| 両方の large を半分に縮めたもの | 0.58% |
| Google large と手元 large | 0.51% |

- Google の medium は large を素直に縮めた画像ではなく、輪郭を強める処理（シャープ化）が入る。字の縁に暗い縁取りが出るが、字の位置はずれていない。手元をどう直しても、この分は medium の差に残る。
- large どうしの差（0.51%）と、両方を半分に縮めた差（0.58%）がほぼ同じなので、large にはこの癖がほとんどない。等幅の字が多いページ（parity p8・p17）は、medium では実際より悪く見えた。
- large の画像は medium の約 1.2 倍の大きさ（PNG がよく縮むため）で、比べる時間は約 3.5 倍（parity 20 ページで 5.5 秒）。

保存した Google の形と今の出力の差は、ページ番号の枠（Google だけにある placeholder SLIDE_NUMBER）だけ（全見本で 53 件。組み直す前の参照では、構造の違いで 2,404 件あった）。要素の位置・大きさ・表の行の高さは、presentations.get では組んだ値のまま（この見本では、Google が描くときに伸ばした表の行も、API の `rowHeight` は伸ばす前の値だった）。そのため表の行の伸び・コネクターの線は画素の差で見る。

主な差（`expected.json` の `notes`）:

- svg（全ページ）: 字の形・太さが 1 画素ほどずれる（ベースラインは #6 で合わせた）。ページ番号を描かない。
- svg: リンクの下線（parity p10、samples p10）。コネクターの矢印とアイコンの色（parity p17）。resvg は大きな画像（アイコンの 512 px の PNG）を縮めるときに滑らかにしないので、アイコンの縁が粗い（ブラウザーと Google は滑らか）。
- google: ページ番号の枠は Google がレイアウトから作り、local.ts は作らない。

- svg: 表の行を字に合わせて伸ばし、箇条書きの印を Google の黒丸の大きさ・位置で描き、円柱のふたを暗くしないようにした。行間で増えた分も行の下に足す（[rendering.md](rendering.md)）。large で測って決めた。
- svg: 会社のテンプレートの装飾の直角三角形（`RIGHT_TRIANGLE`）を四角に描いていた。#18 で描くようにした。
- engine: 禁則（小書きのかな・長音）と kern、行に収める余裕（parity p19・p20）は #18 で Google に合わせた（[rendering.md](rendering.md)）。

## 残ること

- 見本を組み直したり、テーマを替えたりしたら、Google の画像を取り直す（`googleReference(pid, { size, out: "fixtures/compare/<名前>/<size>" })`。small・large の `presentation.json` は medium と同じなので消す）。
- resvg がアイコン（512 px の PNG）を縮めるときの粗さ。手元の画像と compare にだけ出る（ブラウザーでは出ない）。
- ガントの見出し行は、空のセルの既定の字の大きさで伸び、バー・節目・今日の線とずれる（samples p15）。保存した Google の画像にも同じずれがあり、SVG だけを直すと両者が離れる。配置計算を両方で直す作業は [#29](https://github.com/mats16/open-declarative-office/issues/29) で扱う。
