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

`fixtures/compare/` に、次の見本の Google の画像（small・medium、lossless の PNG）と形（`medium/presentation.json`。画像の一時 URL は消してある）を置いた。`packages/slides/test/compare.test.ts` が Google を呼ばずに全ページを比べ、`fixtures/compare/expected.json` の値と照らす。

| 名前 | 組んだもの | テンプレート |
|---|---|---|
| `parity` | `fixtures/parity/deck.json`（20 ページ） | `template navy --from-base` |
| `samples` | `fixtures/samples/deck.json`（22 ページ） | `template navy --from-base` |
| `parity-white`・`parity-blue` | `fixtures/parity/deck_themes.json`（8 ページ。テーマを書かない） | `template white --from-base`・`template blue --from-base` |
| `parity-template` | `fixtures/parity/deck_template.json`（表紙・扉 2 つずつと本文 1 ページ） | 装飾のある会社のテンプレート（white）。`template save` で `parity-template/tpl` に保存し、そのテーマのファイル（`white.json`）も置いた |

parity は 2026-12-03 に 20 ページで組み直した（p1〜17 の画像は前と画素まで同じだった）。samples は組み直していない。

- 違う画素の割合が、ページ・大きさごとの期待値 + 0.2% を超えたら落ちる。描画を直して減ったら `OD_UPDATE_COMPARE=1 bun test packages/slides/test/compare.test.ts` で数を書き直す（`notes` は残る）。
- 形の差は、期待値と同じでなければ落ちる（減っても落ちるので、直したら書き直す）。
- `notes` に、目で見た差を直す場所（`svg`・`google`・`engine`）ごとに書いた。全ページ・見本全体に共通するものは最上位の `notes`。

測った値（違う画素の割合）:

| 見本 | small | medium |
|---|---|---|
| parity（20 ページ） | 0.54–10.44%（中央 3.64%） | 0.60–3.31%（中央 1.95%） |
| samples（22 ページ） | 0.24–10.57%（中央 2.34%） | 0.30–3.84%（中央 1.67%） |
| parity-white（8 ページ） | 1.13–7.69%（中央 3.68%） | 0.62–3.07%（中央 2.02%） |
| parity-blue（8 ページ） | 0.75–5.57%（中央 3.12%） | 0.32–3.25%（中央 1.60%） |
| parity-template（5 ページ） | 0.42–1.25%（中央 0.55%） | 0.36–1.82%（中央 0.55%） |

（parity の中央が前の 2.49% より下がったのは、差の小さいページ（p18〜20）を足したため。p1〜17 の値は変わらない）

保存した Google の形と、保存した時点の出力の差は、ページ番号の枠（Google だけにある placeholder SLIDE_NUMBER）だけだった。要素の位置・大きさ・表の行の高さは、presentations.get では組んだ値のまま（この見本では、Google が描くときに伸ばした表の行も、API の `rowHeight` は伸ばす前の値だった）。そのため表の行の伸び・コネクターの線は画素の差で見る。

箱の背景と文字を別の図形にしてグループ化した変更（[slides-text-shape-grouping.md](slides-text-shape-grouping.md)）のあとも、Google の参照は変更前のものを残している。図形の追加でページ内の採番も変わるため、現在の構造の期待値には、追加・削除だけでなく、別の図形どうしを対応づけた位置の差も含まれる。これは Google 上で図形が動いたことを示さない。画素の期待値と許容値は変えていない。新しい構造で Google のデッキを組んで参照を取り直す確認は未実施。

主な差（`expected.json` の `notes`）:

- svg（全ページ）: 字の形・太さが 1 画素ほどずれる（ベースラインは #6 で合わせた）。ページ番号を描かない。
- svg: 表の行を字に合わせて伸ばさない、箇条書きの記号と字下げ、リンクの下線（parity p10、samples p10）。円柱の上面（parity p4・p15）。コネクターの矢印とアイコンの色（parity p17）。予定表の行の名前の縦位置（samples p19）。
- engine: 箇条書きのセルの行の最小の高さが、Google が描く字の高さより低い（parity p10、samples p10）。
- google: ページ番号の枠は Google がレイアウトから作り、local.ts は作らない。

- svg: 会社のテンプレートの装飾の直角三角形（`RIGHT_TRIANGLE`）を四角に描いていた。#18 で描くようにした。
- engine: 禁則（小書きのかな・長音）と kern、行に収める余裕（parity p19・p20）は #18 で Google に合わせた（[rendering.md](rendering.md)）。

## 残ること

- 見本を組み直したり、テーマを替えたりしたら、Google の画像を取り直す（`googleReference(pid, { size, out: "fixtures/compare/<名前>/<size>" })`。small の `presentation.json` は medium と同じなので消す）。
- `large` の画像は置いていない（medium の 4 倍の大きさ）。必要なときは `--presentation … --size large` で取る。
