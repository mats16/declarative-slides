---
name: release-npm
description: Release od-slides to npm and GitHub Releases (version bump, v* tag, draft release, publish). Use when asked 「リリースして」「npm に出して」「rc を出して」「リリースが止まっている」, or to check where a release is stuck.
---

# od-slides の npm リリース

決まりと初回の npm 側の設定は [docs/release.md](../../../docs/release.md) にある。先に読む。ここには、エージェントが進める順番と止まりやすい所だけを書く。

## 今どこまで進んだか

```sh
grep '"version"' packages/slides/package.json
git ls-remote --tags origin 'v*'
gh release list -L 5
gh run list -L 5 --workflow release.yml
gh run list -L 5 --workflow publish.yml
```

- タグがない: 手順 1・2 がまだ。
- 下書きのリリースしかない: 手順 3 が人の作業で止まっている。
- `publish.yml` が `waiting`: environment `npm` の承認待ち。
- `publish.yml` が失敗: ログを `gh run view <id> --log-failed` で読む。初回は secret `NPM_TOKEN` の登録漏れが多い。

## 手順

1. 版を上げる。`main` から分けたブランチで `packages/slides/package.json` の `version` だけを変え、`git commit -s` する。版に `-` があれば（`0.1.0-rc.1`）npm の dist-tag は `next` になる。PR を作るのはユーザーに頼まれたときだけ。
2. 版上げが `main` に入ったら、`main` の先頭にタグを付けて push する。タグは外に出る操作なので、ユーザーに確かめてから。
   ```sh
   git fetch origin main
   git tag v<版> origin/main && git push origin v<版>
   ```
   `release.yml` がタグと版を比べ、テスト・型・tarball・3 つのバイナリを確かめて、下書きのリリースを作る。
3. 下書きの中身（`od-slides-<版>.tgz`・バイナリ・`SHA256SUMS`）を確かめ、GitHub で Publish する。公開は人がする。
4. `publish.yml` が tarball を `SHA256SUMS` と版で確かめて `npm publish` する。結果は https://www.npmjs.com/package/od-slides で見る。

## してはいけないこと

- 手元から `npm publish` しない。社用の端末では registry.npmjs.org に繋がらず、`npm view` も失敗する。
- 出した版のタグを付け直さない。npm は同じ版を 2 度出せない。直すときは版を上げる（`-rc.2` など）。
- 手元の `bun test` は Bun 1.4.5（`.bun-version`）で回す。違う版ではビューアーのテストが 1 件落ちる。
