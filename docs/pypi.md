# 単体バイナリを PyPI に出し、uvx・pip で使えるようにする（計画）

Python と pip しかない環境でもスライドを組めるようにする計画。中身は、いまリリースに付けている `bun build --compile` の単体バイナリのまま変えない。OS・CPU ごとの wheel に入れて PyPI の `d2slides` として出す。ruff と同じ形にする（ruff の wheel は、Rust のバイナリを `ruff-<版>.data/scripts/ruff` に置いているだけ）。

```sh
uvx d2slides@0.1.0 render deck.json --out out   # uv がある環境
pip install d2slides && d2slides render ...    # pip しかない環境（pipx run d2slides も同じ）
```

## 進み具合（2026-12-03）

- 済み：`tools/build_wheel.py`（と `build_wheel.test.ts`）、タグの点検の `tools/check_wheel.sh`、release.yml の `binary` のジョブで wheel を組んで確かめること、リリースへの添付、リポジトリ直下の `LICENSE` と npm の tarball への写し、release.md。
- 手元（darwin-arm64、Bun 1.4.5）で確かめた：`minos` は 13.0、リンクは `/usr/lib` の下だけ。バイナリは 94 MB、wheel は 42 MB。空の venv に pip 21.2（Python 3.9）で入れて `smoke_bin.sh` が通り、`uv pip install` と `uvx --from` でも動いた。`check_wheel.sh` は、わざと `macosx_12_0` にした wheel で落ちた。
- 済み（2026-12-04、#39）：publish.yml の `pypi`・`pypi-install` のジョブ（`tools/check_release_wheels.py` で確かめてから出す。リポジトリの変数 `PYPI_PUBLISH` が `true` のときだけ走る）、release.yml の `twine check --strict`（そのために METADATA に説明を入れた）、README、release.md の公開の手順と初回の設定。
- まだ：Linux の測定（手元はネットワークがなく、Linux 向けの Bun を取れなかった。最初の CI で `check_wheel.sh` が出す値を見る）、前提の許諾の作業（#38）、`License-Expression`、名前の確認と Trusted Publishing の登録、`PYPI_PUBLISH` を入れること（release.md の「初回だけ（PyPI・TestPyPI 側の設定）」）。

## 方針

- wheel にはバイナリと許諾のファイルだけを入れる。Python の起動用スクリプトは書かない。`.data/scripts/` に置いたファイルは、pip と uv が実行の権限を付けたまま、venv の `bin/` に入れる。
- 1 つのタグから、npm の tarball と単体バイナリと同じ CI で wheel を組む。バイナリは組み直さず、release.yml の `binary` のジョブで組んだものを詰める。
- sdist は出さない。対応していない OS・CPU（Windows・Intel の Mac・musl の Linux）では、pip と uv が「合う配布物がない」と言って止まる。それでいい。
- 初回の実行時に GitHub からバイナリを取る小さな Python パッケージにはしない。社内のネットワークで GitHub が閉じていると動かないし、checksum の確認も自分で書くことになる。
- prerelease（版に `-` があるもの）は TestPyPI に、正式な版だけを PyPI に出す（「prerelease の扱い」）。

## 前提：同梱した依存の許諾の義務を満たす

wheel を PyPI に出す前に、別の issue・PR（#38）で済ませる。npm の tarball と単体バイナリにも同じ不足があるので、PyPI の作業には混ぜない。publish.yml の `pypi` のジョブは足したが、済むまでリポジトリの変数 `PYPI_PUBLISH` を入れず、走らせない。

- `@resvg/resvg-wasm` の wasm には、tiny-skia（BSD-3-Clause）、rustybuzz・ttf-parser・fontdb・roxmltree・png・flate2 など、40 ほどの Rust のクレートが入っている。ところが `tools/licenses/resvg-wasm-2.6.2.txt` には MPL-2.0 の本文しかない。BSD と MIT は、配る物に許諾の表示を含めることを求める。
- 入っているクレートとその版は、wasm の文字列から推さない。resvg-js の `v2.6.2` のタグの `Cargo.lock` から取る。クレートごとの許諾は、それぞれの crate の `Cargo.toml` の `license` と、同梱されている許諾のファイルで確かめる。原文を `tools/licenses/resvg-wasm-2.6.2.txt` に足す。`licenses.ts` は npm のパッケージの許諾のファイルしか拾わないので、これは手で補う。
- 同じ目で、ほかの wasm（`@jsquash/webp` の libwebp は `LICENSE.codec.md` で入っている）と Bun の表に抜けがないかも見直す。
- **LGPL（Bun の中の JavaScriptCore・WebKit・tinycc）**：単体バイナリは Bun を静的にリンクしているので、手を加えていなくても、利用者がライブラリを変えて組み直せるようにする義務がかかる。表示を付けるだけでは済まない。
  - 組み直す手順を確かめて書く。Bun の許諾の手順で、変えた JavaScriptCore の `bun` を組む。その `bun` で、同じタグの d2slides を `bun build --compile packages/slides/src/cli.ts` する。`--compile` が、動かした `bun` そのものを埋め込むのか、配布の Bun を取ってくるのかは確かめる（手元では、別の OS・CPU の target だと `bun-<target>-v1.4.5` を取りに行き、同じ target ならネットワークなしで組めた。だから同じ OS・CPU の上で組み直せば、組んだ `bun` が入るはず）。手順を 1 度通して、組み直したバイナリが `smoke_bin.sh` を通ることを確かめる。
  - 確かめた手順は `THIRD_PARTY_LICENSES.md`（`--binary` 版）と release.md に書く。d2slides 側の材料（ソース・`bun.lock`・`.bun-version`）は、同じタグの公開リポジトリにある。
  - 対応するソースの渡し方を決める。WebKit は、Bun 1.4.5 の `WEBKIT_VERSION` が指す oven-sh/WebKit の commit を固定の URL で示す。LGPL は、配布物と同じ場所から同等に取れることを求めている。だから、他人の GitHub を示すだけで足りるのか、その commit のソースを GitHub Releases に付けるのかは、ここで決める（大きさの問題もある）。tinycc も同じく決める。
- **MPL-2.0（resvg-wasm）**：手を加えずに同梱するので、こちらのコードに MPL はかからない。実行形式で配るときに、受け取った人へソースの取り方を知らせる義務がある。resvg-js の `v2.6.2` と、中の resvg の版のソースの場所を表示に書く。
- 本体の LICENSE を MIT にすること自体は、どの依存とも両立する（GPL だけの依存はない。jszip・zstd は MIT・BSD の側を選ぶ）。配ってよいかは、上の表示と LGPL・MPL の義務を満たしたかで決まる。
- **同梱物の許諾の式**：調べ終えたら、配る物ごとに、中身全部の許諾を SPDX の式（`AND` でつなぐ。2 つから選べるものは `(MIT OR GPL-3.0-or-later)` のように括る。SPDX に ID がないもの〔ICU など〕は、ID を確かめるか `LicenseRef-…` にする）にして、表にしておく。wheel は Bun を含む式、npm の tarball は Bun を含まない式になる。

## wheel の中身

ファイルの名前は `d2slides-<PEP 440 の版>-py3-none-<プラットフォーム>.whl`。

```
d2slides-0.1.0.data/scripts/d2slides        # 単体バイナリ（zip の属性で 0755）
d2slides-0.1.0.dist-info/METADATA            # Metadata-Version 2.4、Name、Version、Summary、Project-URL、License-File（License-Expression は前提が済んでから）
d2slides-0.1.0.dist-info/WHEEL               # Wheel-Version: 1.0、Root-Is-Purelib: false、Tag: py3-none-<プラットフォーム>
d2slides-0.1.0.dist-info/licenses/LICENSE
d2slides-0.1.0.dist-info/licenses/THIRD_PARTY_LICENSES.md   # binary のジョブで作る --binary 版
d2slides-0.1.0.dist-info/RECORD              # 各ファイルの sha256（urlsafe base64、= なし）と大きさ
```

`License-Expression` は、本体の許諾ではなく、その wheel に入っているもの全部の許諾を表す。wheel には Bun（LGPL を含む）と resvg-wasm（MPL-2.0）なども入るので、`MIT` だけにはしない。前提で作った wheel 用の式を `build_wheel.py` に固定で書く。それまでは `License-Expression` を書かない（間違った式を書くよりよい。`License-File` だけでも Metadata 2.4 として通る）。PyPI は SPDX の式として検証するので、手順 1 で、その式が `pip`・`uv`・PyPI（TestPyPI）に通ることも確かめる。`License-File` には `LICENSE` と `THIRD_PARTY_LICENSES.md` の両方を書く。

版は PEP 440 に書き換える。`0.1.0` → `0.1.0`、`0.1.0-rc.1` → `0.1.0rc1`、`-beta.N` → `bN`、`-alpha.N` → `aN`。それ以外の `-` は止める。

wheel の大きさは、darwin-arm64 で 94 MB のバイナリを deflate で詰めて 42 MB だった。PyPI のファイル 1 つの上限（既定 100 MB）には収まる。

## プラットフォームのタグ

| バイナリ | タグ |
|---|---|
| `d2slides-darwin-arm64` | `macosx_13_0_arm64`（測った） |
| `d2slides-linux-x64` | `manylinux_2_28_x86_64`（まだ測っていない） |
| `d2slides-linux-arm64` | `manylinux_2_28_aarch64`（まだ測っていない） |

タグは「この環境なら動く」という約束になる。下限を実際より低く書くと、古い環境に入るが起動しない。だから当て推量はしない。測った値を `build_wheel.py` に固定で書き、CI で毎回バイナリの実際の要求と比べ、ずれたら落とす。Bun の版を上げてずれたら、そこで測り直して書き直す。

- **Linux のタグの選び方**：pypa のコンテナがある下限（`manylinux2014`＝2.17、`manylinux_2_28`、`manylinux_2_34`）のうち、測った要求を満たすいちばん低いものにする。コンテナで動かして確かめられるからである。いまの 2.28 は、手元にあった Bun 1.2.20 の linux-x64 が `GLIBC_2.25` まで、`NEEDED` は libc・libpthread・libdl・libm・ld-linux だけだったことからの見込みで、1.4.5 の値は最初の CI で確かめる。
- **Linux**：manylinux は glibc の版だけでなく、外部の共有ライブラリとそのシンボルの版も含めた約束になる。だから `GLIBC_` の最大の版だけでは決めない。`auditwheel` が `.data/scripts/` の実行ファイルを見るかに頼らず、`tools/check_wheel.sh` で方針を直接当てる。`readelf -d` の `NEEDED` が manylinux の許すライブラリ（libc・libm・libpthread・libdl・librt・ld-linux など）だけであること、`objdump -T` の `GLIBC_` の版がタグの下限以下であることを確かめる（libstdc++ が要るようになったら、`GLIBCXX_`・`CXXABI_` も比べる。いまは `NEEDED` に入った時点で落ちる）。
- **Linux の下限の環境で動かす**：Ubuntu 24.04 の runner で動くだけでは、古い環境で動くかは分からない。宣言したタグと同じ下限の pypa の manylinux のコンテナ（`quay.io/pypa/manylinux_<x>_<y>_<arch>`）で、wheel を venv に入れて `smoke_bin.sh` を通す。
- **macOS**：`otool -l` の `LC_BUILD_VERSION` の `minos` をタグにする。dyld はこれより古い macOS では起動を拒むので、タグと実際の要求がずれる心配は少ない。それでも CI で `minos` を読み、固定のタグと同じかを比べる。`otool -L` で、リンクしているのが `/usr/lib` と `/System` の下だけであることも確かめる。

## prerelease の扱い

PyPI に正式な版がまだなければ、`pip install d2slides` と `uvx d2slides` は版を書かなくても rc を選ぶ（rc だけの配布物で、pip と uv の両方で確かめた）。正式な版が出た後も、利用者が pip の `--pre` や uv の `--prerelease allow` を付ければ、rc が入る。

そこで、版に `-` があれば TestPyPI に、なければ PyPI に出す。npm の `next` の dist-tag と役は同じで、試す人だけが入れる。

```sh
uvx --index https://test.pypi.org/simple/ d2slides@0.2.0rc1 --version
```

PyPI の最初の版は、正式な版（今の `0.1.0-rc.1` の次なら `0.1.0`）にする。

## 手順

1. **測る・確かめる**：
   - 手元と CI の 3 つの runner で、`minos`・`NEEDED`・シンボルの版を出し、Bun 1.4.5 の値を `build_wheel.py` に書く（darwin-arm64 は済み。Linux は最初の CI の `check_wheel.sh` の出力で確かめ、2.28 より下げられるなら下げる）。
   - PyPI と TestPyPI に `d2slides` という名前が空いているかを確かめる。
   - 前提で決めた wheel 用の `License-Expression` を入れた試しの wheel を、`pip`・`uv` で入れ、`twine check` を通す。式が SPDX として通らなければ、TestPyPI に上げる前に直す。
2. **`tools/build_wheel.py`**（済み）：`python3 tools/build_wheel.py <バイナリ> <target> <package.json の版> <出力先>` で wheel を 1 つ組む。
   - 標準ライブラリ（`zipfile`・`hashlib`・`base64`）だけで書く。tools/ には Python の書き出し用スクリプトがすでにあるし、Bun と Node には zip を書く API がない。
   - target からタグを引き、版を書き換え、RECORD を最後に書く。
   - 入ってきた値は検証して止める（target が表にない、版が書き換えられない、許諾のファイルがない）。
3. **release.yml の `binary` のジョブ**（済み）：`smoke_bin.sh` の後で wheel を組み、確かめる。
   - タグの点検：`sh tools/check_wheel.sh <wheel>`（Linux は `NEEDED` と `GLIBC_`、macOS は `minos` と `otool -L`）。
   - `python3 -m venv` の空の venv に `pip install --no-index <wheel>` で入れ、`sh tools/smoke_bin.sh <venv>/bin/d2slides <版>` を通す（pip が入れた実行ファイルで、いまと同じ点検をする）。
   - Linux は、下限の manylinux のコンテナでも同じく venv に入れて `smoke_bin.sh` を通す。
   - `astral-sh/setup-uv` で uv を入れ、`uvx --no-index --from <wheel> d2slides --version` が版を返すことを確かめる。
   - wheel を `bin-<target>` の artifact に加える。
4. **release.yml の `release` のジョブ**：変えるところはない（`dist/release/*` を全部 `SHA256SUMS` に入れてリリースに付けるので、wheel もそこに入る）。`chmod +x d2slides-*-*64` は wheel の名前（`d2slides-…`）には当たらない。
5. **publish.yml に `pypi` のジョブを足す**（済み。走らせるのは前提が済んでから）：`id-token: write`。版に `-` があれば環境 `testpypi`、なければ `pypi` を使う。
   - リリースから `*.whl` と `SHA256SUMS` を取る。`SHA256SUMS` には npm の tarball やバイナリも載っているので、npm のジョブと同じく `sha256sum --check --ignore-missing` で確かめる。
   - `--ignore-missing` は、取れなかったファイルを黙って飛ばす。だから wheel が 3 つちょうどあること、名前がタグを書き換えた版と 3 つのプラットフォームのタグに合うことも確かめる。
   - `pypa/gh-action-pypi-publish` で出す（TestPyPI なら `repository-url: https://test.pypi.org/legacy/`）。
   - npm のジョブとは並べて走らせ、片方が落ちてももう片方は止めない。
6. **Trusted Publishing**：PyPI と TestPyPI は、パッケージがまだなくても「pending publisher」として登録できる（npm と違って、初回のトークンは要らない）。それぞれに、リポジトリ・`publish.yml`・環境（`pypi`・`testpypi`）を、権限のある人がブラウザーで登録する。GitHub 側には環境 `pypi` と `testpypi` を作る。
7. **文書**：
   - [release.md](release.md)（表と手元での確かめ方は済み）：出すものの表に wheel を足す。手元での確かめ方（`bun run build:bin && python3 tools/build_wheel.py … && uvx --from …`）、prerelease は TestPyPI に出すこと、PyPI と TestPyPI の初回の設定を書く。
   - README：入れ方に `uvx` と `pip install` を足す。`uvx` には uv が要ることと、pip しかなければ `pip install` か `pipx run` を使うことを書く。
   - この文書は、実装したら計画の部分を消し、release.md に吸収する。
8. **許諾**（`LICENSE` と npm への写しは済み。npm の `license` は前提の後）：リポジトリの直下に MIT の `LICENSE`（`Copyright (c) 2026 mats16`。ai-desktools と同じ持ち主なので、移植元の表示もこれで足りる）を置き、`tools/build_npm.ts` が `LICENSE` を npm の tarball にも写すようにする。npm の `license` も、wheel と同じ理由で、tarball に同梱したものの式（前提の表の npm 用）を書く。
9. **issue**：#12 に、前提の許諾表示の issue と、この作業の issue をつなぐ。PR はそれぞれ 1 つにする。

## 確かめること

- 手元（darwin-arm64）で `bun run build:bin` → `build_wheel.py` → 空の venv に `pip install` → `smoke_bin.sh` を通す。`uvx --from <wheel> d2slides --version` も通す。
- `python3 -m zipfile -l <wheel>` で中身を見る。`pip install` の後で `<venv>/bin/d2slides` に実行の権限があることも確かめる。
- CI で 3 つの wheel が組めて、タグの点検と、runner と下限のコンテナでの点検が通ること。
- わざと低いタグ（例：`manylinux_2_17`）を書いて、CI のタグの点検が落ちることを一度確かめる。
- 最初の rc を TestPyPI に出し、`uvx --index https://test.pypi.org/simple/ d2slides@<版>` で入って動くことを確かめてから、正式な版を PyPI に出す。

## やらないこと・残ること

- Windows・Intel の Mac・musl（Alpine）。バイナリ自体を出していないので、使う人が出てから、バイナリと一緒に足す。
- x64 は [Bun 1.4 の CPU 要件](https://bun.sh/docs/installation#cpu-requirements) と同じく SSE4.2（Nehalem 以降）が必要。AVX2 は不要で、`-baseline` は同じバイナリの別名になっている。wheel の `x86_64` タグでは命令セットを区別できないので、pip・uv がインストールできても、SSE4.2 のない CPU・仮想マシンでは実行できない。
- `python -m d2slides`。Python から呼ぶ人が出てから足す。
- 書体：render と html は、書体がキャッシュになければ Google Fonts から取る。ネットワークが閉じた環境では、いまと同じく `--fonts` で渡す。
- Google の認証：`auth.ts` は gcloud なしで動くが、認証情報の JSON を作る案内（`LOGIN`）は gcloud を前提にしている。Python しかない環境で Google Slides に上げるなら、`GOOGLE_OAUTH_ACCESS_TOKEN` で渡すしかない。gcloud のない環境での入手手段は、別の issue にする。ローカルの SVG・WebP・HTML には関わらない。
