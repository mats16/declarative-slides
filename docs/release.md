# リリース（#8）

同じタグから、単体バイナリ（GitHub Releases）と npm の `od-slides` を出す。バイナリはスキルにも git にも入れない。

## 出すもの

| ファイル | 中身 |
|---|---|
| `od-slides-darwin-arm64`・`-darwin-x64`・`-linux-x64`・`-linux-arm64` | `bun build --compile` の単体バイナリ（Node も Bun も要らない。約 65 MB） |
| `od-slides-<版>.tgz` | npm に出す tarball（`dist/npm` を `npm pack` したもの） |
| `slides-v1.schema.json`・`slides-v2.schema.json` | `od-slides schema`・`schema --v2` の JSON Schema |
| `SHA256SUMS` | 上の全部の SHA-256 |
| `THIRD_PARTY_LICENSES.md` | 単体バイナリに同梱した依存と Bun の許諾（npm の tarball 内にも依存の許諾を入れる） |

npm の tarball は依存を持たない。非公開の `@od/core` も、pptxgenjs・resvg・jSquash・BudouX も JS にまとめ、wasm・組み込みのテーマ・白紙の pptx は隣のファイルにする。まとめた依存の許諾は `THIRD_PARTY_LICENSES.md` に書く。入口は `od-slides`（Node）、`od-slides/browser`、`od-slides/viewer` と CLI の `od-slides`。型の宣言も入れる。組むのは `tools/build_npm.ts`、`packages/slides/package.json` の名前・版・説明・repository を写す。

Windows は、使う人が出てから足す。

## 手元で確かめる

```sh
bun run test:node                      # dist/npm を組み、pack した tarball を空のフォルダに入れて、Node の import・型・npx・bunx を通す
node tools/smoke_node.mjs dist/release # tarball を dist/release に残す（中身は npm pack --dry-run dist/npm でも見られる）
bun run build:bin && sh tools/smoke_bin.sh dist/od-slides   # 手元の OS・CPU のバイナリを、PATH に Node・Bun のない状態で動かす
```

どちらの点検もレジストリに繋がない（tarball は依存を持たないので `npm install --offline` で入る）。render は書体を `~/.cache/od-slides/fonts` から読み、なければ Google Fonts から取る。

## 出す手順

1. `packages/slides/package.json` の `version` を上げて main に入れる。
2. `v<版>` のタグを付けて push する。`.github/workflows/release.yml` が、Bun 1.2.20 でテスト・型・npm の tarball の点検をし、4 つの OS・CPU の runner でバイナリを組んで動かす。タグと版が違えば止まる。
3. 全部通ると、成果物と `SHA256SUMS` を付けた下書きのリリースができる。版に `-` があれば（`1.0.0-rc.1`）GitHub でも prerelease にする。中身を確かめて公開する。
4. 公開すると `.github/workflows/publish.yml` が、リリースの tarball を `SHA256SUMS` と版で確かめてから `npm publish` する。版に `-` があれば（`1.0.0-rc.1`）dist-tag を `next` にする。

PR と main への push でも、`release.yml` の点検とバイナリの組み立てまでは回る（リリースは作らない）。

### 初回だけ（npm 側の設定）

Trusted Publishing は、npm にパッケージがあってから登録する。初回は npm のトークンで、同じ `publish.yml` から出す。手元からは出さない（社用の端末では hosts で registry.npmjs.org が 127.0.0.1 を向き、`npm login` も `npm publish` もできない）。npm 側の作業は、権限のある人がブラウザーで行う（開けなければスマホなど別の端末）。

1. npmjs.com で 2FA を有効にし、Granular Access Token を作る。権限は Read and write、対象は All packages（まだパッケージがない）、期限は最短、Bypass 2FA を付ける。
2. GitHub の environment `npm` に、secret `NPM_TOKEN` として登録する。`publish.yml` の `npm publish` は、この secret を `NODE_AUTH_TOKEN` で渡す。
3. 最初の版を「出す手順」どおりにリリースする。Actions がトークンで出す（`--provenance` を付けるので、初回から出どころの証明が付く）。
4. npmjs.com の `od-slides` → Settings → Trusted Publisher に、GitHub Actions・`mats16/open-declarative-office`・workflow `publish.yml`・environment `npm` を登録する。登録から 2 日以内に OIDC で 1 度も出さないと失効するので、続けて次の版を出す。npm 11.5.1 以上が要る（`node-version: 24` は最新の 24.x を使い、v24.5.0 から 11.5.1 以上が入っている）。
5. 次の版を出す前に、npm のトークンと GitHub の secret `NPM_TOKEN` を消し、`publish.yml` の `NODE_AUTH_TOKEN` の行を外して main に入れる。その状態で次の版を出し、OIDC で公開できることを確かめる。必要なら `od-slides` の Publishing access を「Require 2FA and disallow tokens」にする。

その後は、リリースの公開で npm に出る（トークンを置かない）。GitHub の environment `npm` に承認者を付ければ、出す前に止められる。

`od-docs` の名前は、配布物ができるまで取らない。

## macOS でのダウンロード

バイナリは Bun が付ける ad-hoc 署名だけで、Developer ID の署名と公証はしていない。ブラウザーで落とすと検疫の属性が付き、Gatekeeper に止められることがある。`curl -LO` で落とすか、`xattr -d com.apple.quarantine od-slides-darwin-arm64` で属性を外す。どちらの場合も、ダウンロード後に `chmod +x od-slides-darwin-arm64` で実行権限を付けてから `./od-slides-darwin-arm64 --version` で確かめる（x64 版はファイル名を読み替える）。公証は Apple Developer Program のアカウントを用意してから足す。

手元の確認（2026-12-03、macOS 26.7、社用の端末）では、検疫の属性を付けたバイナリが 1 度目は終了コード 137 で止められて消え、2 度目は動いた。端末の保護ソフトの影響を切り分けていないので、利用者の環境での結果とはみなさない。
