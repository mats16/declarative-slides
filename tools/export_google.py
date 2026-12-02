#!/usr/bin/env python3
"""google の作業（packages/slides/src/google/）の見本: 見本のデッキのページのハッシュ（pages_of）と、build_plan の結果。

usage: python3 tools/export_google.py <ai-desktools の checkout> [<出力先>]
  export_python.py と同じに見本の JSON を組み（ID の先頭は r0）、テーマごとに fixtures/google/<theme>/plan.json を書く。
  build_plan には、前に組んだデッキとして、ページを入れ替え・消し・ハッシュのないページを足した slides を渡す（Google は呼ばない）。
  手元の画像は fixtures/google/images/ に写し、パスはファイル名にする。checkout は読むだけ。
"""
import json, os, shutil, sys, tempfile
from pathlib import Path

src = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "fixtures" / "google").resolve()
scripts = src / "skills" / "build-slides" / "scripts"
sys.path.insert(0, str(scripts))
sys.dont_write_bytecode = True
os.environ["DESK_CONFIG"] = ""

work = Path(tempfile.mkdtemp(prefix="odo_export_google_"))
(work / "desk.toml").write_text('[brand]\ncopyright = "© Example"\ncompany = "Example"\n')
shutil.copytree(src / "skills" / "build-slides" / "samples" / "json", work / "build")
os.chdir(work / "build")

import build_slides as B  # noqa: E402

B.new_run = lambda: "r0"
(out / "images").mkdir(parents=True, exist_ok=True)


def export(theme):
    deck = json.loads(Path("deck.json").read_text())
    deck["theme"] = theme
    Path("deck_t.json").write_text(json.dumps(deck, ensure_ascii=False))
    B.PHRASES.clear()
    _, _, p = B.deck_context("deck_t.json")
    m = B.load_make("deck_t.json")
    B.phrase_prefetch(m.make)
    d = B.Deck(m.NAME)
    m.make(d)
    d.finish()
    reqs = json.loads(B.resolved(d, p))
    owner, digest, links, full = B.pages_of(d, reqs)
    for f in d.images:
        shutil.copy(f, out / "images" / Path(f).name)
    # 前に組んだデッキ: 1 枚目と 3 枚目を入れ替え、2 枚目を消し、ハッシュのないページを足す。4 枚目はノートも入れた前の ID（2026-10-23 より前の build）
    names = {sid: n for n, sid in d.page_names.items()}
    ident = lambda s, h: f"{s}{'k' + B.page_key(names[s]) if s in names else ''}h{h}"
    s = d.slides
    olds = [ident(s[2], digest[s[2]]), ident(s[0], digest[s[0]]), ident(s[3], full[s[3]]), "legacy_page"] + [ident(x, digest[x]) for x in s[4:]]
    live = {**p, "slides": [{"objectId": o} for o in olds]}
    x = B.build_plan("p" * 10, d, p=live)
    (out / theme).mkdir(exist_ok=True)
    (out / theme / "plan.json").write_text(json.dumps({
        "images": [Path(f).name for f in d.images], "page_names": d.page_names, "run": d.run,
        "owner": owner, "digest": digest, "full": full, "links": {k: sorted(v) for k, v in links.items()},
        "olds": olds, "plan": {"ids": x.ids, "keep": x.keep, "frozen": sorted(x.frozen), "body": x.body, "old": x.old, "moves": x.moves, "rebuilt": x.rebuilt, "font": x.font},
    }, ensure_ascii=False, indent=1) + "\n")
    print(theme, len(d.slides), "pages", file=sys.stderr)


for theme in ("navy", "white", "blue"):
    export(theme)
shutil.rmtree(work, ignore_errors=True)
