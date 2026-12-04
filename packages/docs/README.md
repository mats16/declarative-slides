# d2docs

markdown で書いた文書（`doc.md`）を Google Docs に組み、組んだ文書を点検して doc.md と照らすパッケージ。ai-desktools の `build-docs` の `docs.py`・`doc_lint.py` を移した。npm にはまだ公開しない。スライドは [dslides](https://www.npmjs.com/package/dslides)。

この checkout で `bun install` してから、Bun 1.4.5 で実行する（`bun run d2docs <コマンド>`。以下は `node_modules/.bin` を PATH に入れた例）。Node 向けの配布物はまだ作らない。doc.md の頭に `apiVersion: docs/v1` と書けば、`dslides new`・`build`・`check`・`init` に doc.md を渡しても d2docs として動く（`themes`・`lint`・`export` と、doc.md を省いたときは d2docs で）。

```sh
d2docs new <Drive のフォルダ> 20261204_<名前> doc.md --copyright "© 2026 Example, Inc. All rights reserved."   # 空の Google Doc を作って組む
d2docs build <文書の URL> doc.md --copyright …       # 組み直す（URL は変わらない。画面で直されているか、未解決のコメントがあれば止まる。--force）
d2docs check <文書の URL> doc.md                       # JSON・テキスト・lint・PDF・ページの画像（pdftoppm があれば）と、doc.md との照合
d2docs lint doc.json                                   # documents.get の JSON だけを点検する（Google を呼ばない）
d2docs export <文書の URL> out.docx                    # Word か PDF で書き出す
d2docs themes --theme-file themes/docs/acme.json      # テーマの名前と説明
d2docs init recipes/poc/templates/poc_plan/doc.md      # テンプレートを写して ./doc.md を作る
```

doc.md の書き方・テーマのファイルの形・Docs API の落とし穴は、ai-desktools の `skills/build-docs/`（SKILL.md・themes.md・api.md）と同じ。ワークスペースの設定（desk.toml）は読まないので、著作権表示（`--copyright`・`OD_COPYRIGHT`）、テーマのファイル（`--theme-file`）、既定のテーマ（`--default-theme`）、表紙のロゴ（`--logo`）、画像のフォルダ（`--assets`）、言語（`--lang`）は引数で渡す。

## Python との一致

`fixtures/docs/samples/*.md` を Python の `docs.py` で読んで組んだ結果（塊・警告・照合の形・送る要求）を `fixtures/docs/python/` に書き、`packages/docs/test/build.test.ts` が値で比べる。Google と mermaid-cli は呼ばない（決まった返事を返す偽物にする）。docs.py を変えたら書き直す:

```sh
python3 tools/export_docs.py <ai-desktools の checkout>
```

lint と照合は、`doc_lint.py`・`docs.py` の selftest を写したテスト（`check.test.ts`）で確かめる。指摘の文は Python と同じで、決まりの ID（`doc/…`・`text/…`）は `RULES` が持つ。本物の Google での確認は `OD_LIVE_FOLDER=<テスト専用の Drive のフォルダの ID> bun test packages/docs/test/live.test.ts`（組んだ文書は終わりにゴミ箱に移す）。

## 移していないもの

| Python | 理由・代わり |
|---|---|
| `docs.py wording`・`wording.py`・yomiyasu の言い回し | 判断をワークスペースのファイルに残す仕組みなので ai-desktools に残す（docs/lint.md） |
| 出典の表にない数字（`refs.py`）・ワークスペースの点検（`checks.py`）・`lint_runs.jsonl` | 資料のフォルダとワークスペースを読むので ai-desktools に残す |
| `doc_layout.py`（PDF の行の位置で測る、ページの末尾の見出し・余白へのはみ出し・下の空き） | Pillow と `pdftotext -bbox-layout` が要る。check は PDF とページの画像までを作る |
| `docs_doctor.py`・desk.toml の `[docs]`・`recipes/` からテンプレートを名前で探す | ライブラリはワークスペースを読まない。テンプレートは `check --template <doc.md>`・`init <doc.md>` でパスを渡す |
| 組んだ doc.md のフォルダ（appProperties の `docs_py_src`） | 書かない。check には doc.md のパスを渡す |
| `seen.json`（wording が check を見たかの印） | wording を移していないので書かない |
