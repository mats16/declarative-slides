#!/usr/bin/env python3
"""ai-desktools の build_slides.py（Python）の出力を、TS の実装と比べるための見本として書き出す。

usage: python3 tools/export_python.py <ai-desktools の checkout> [<出力先>]
  <checkout> の skills/build-slides/samples/json/ を一時フォルダに写し、テーマごとに
  resolved（解いた形）・requests（組む要求）・local（presentations.get の形）・phrases（文節の切れ目）・warnings を書く。
  ID の先頭（new_run）は r0 に固定する。checkout は読むだけ。
"""
import contextlib, io, json, os, shutil, sys, tempfile
from pathlib import Path

src = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "fixtures" / "python").resolve()
scripts = src / "skills" / "build-slides" / "scripts"
samples = src / "skills" / "build-slides" / "samples" / "json"
sys.path.insert(0, str(scripts))
sys.dont_write_bytecode = True
os.environ["DESK_CONFIG"] = ""

work = Path(tempfile.mkdtemp(prefix="odo_export_"))
(work / "desk.toml").write_text('[brand]\ncopyright = "© Example"\ncompany = "Example"\n')
shutil.copytree(samples, work / "build")
os.chdir(work / "build")

import build_slides as B  # noqa: E402

B.new_run = lambda: "r0"
out.mkdir(parents=True, exist_ok=True)
rel = lambda s: s.replace(str(work / "build") + "/", "").replace(str(work / "build"), ".").replace(str(src), "<ai-desktools>")  # 公開のリポジトリに手元のパスを残さない
(out / "schema.json").write_text(json.dumps(B.spec_schema(), ensure_ascii=False, indent=1) + "\n")


def export(theme):
    deck = json.loads(Path("deck.json").read_text())
    deck["theme"] = theme
    Path("deck_t.json").write_text(json.dumps(deck, ensure_ascii=False))
    B.PHRASES.clear()
    _, _, p = B.deck_context("deck_t.json")
    m = B.load_make("deck_t.json")
    err = io.StringIO()
    with contextlib.redirect_stderr(err):
        B.phrase_prefetch(m.make)
        d = B.Deck(m.NAME)
        m.make(d)
        d.finish()
    reqs = json.loads(B.resolved(d, p))
    q = B.local_json(reqs, d, p)
    t = out / theme
    t.mkdir(exist_ok=True)
    dump = lambda name, o: (t / name).write_text(rel(json.dumps(o, ensure_ascii=False, indent=1)) + "\n")
    dump("resolved.json", d.resolved)
    dump("requests.json", reqs)
    dump("local.json", q)
    dump("masters.json", p)
    dump("phrases.json", {k: sorted(v) if v is not None else None for k, v in sorted(B.PHRASES.items())})
    dump("meta.json", {"slides": d.slides, "images": [rel(i) for i in d.images], "notes": d.notes, "warnings": d.warnings, "dark": sorted(d.dark)})
    print(theme, len(d.slides), "pages", len(reqs), "requests", file=sys.stderr)




def export_text():
    """字幅と改行の部品（em_width・wrap_lines・line_breaks・est_lines）の答え。文は見本の段落、幅と大きさはいくつか。"""
    phrases = json.loads((out / "navy" / "phrases.json").read_text())
    B.PHRASES.clear()
    B.PHRASES.update({k: set(v) if v is not None else None for k, v in phrases.items()})
    cases = []
    for font in ("Noto Sans JP", "DM Sans"):
        B.use_font(font)
        for t in phrases:
            for avail in (1.5, 2.8, 5.0):
                for size, bold, mono in ((11, False, False), (14, True, False), (11, False, True)):
                    ws = [B.em_width(c, mono, bold) * size / 72 for c in t]
                    cases.append({"font": font, "t": t, "avail": avail, "size": size, "bold": bold, "mono": mono,
                                  "em": B.em_width(t, mono, bold), "wrap": list(B.wrap_lines(t, avail, size, mono, bold)),
                                  "breaks": B.line_breaks(t, ws, avail), "est": B.est_lines(t, avail, size, mono, bold),
                                  "parts": B.phrase_parts(t, avail, size, bold, mono)})
    B.use_font("Noto Sans JP")
    (out / "text.json").write_text(json.dumps({"phrases": phrases, "cases": cases}, ensure_ascii=False) + "\n")
    print("text", len(cases), "cases", file=sys.stderr)


for theme in ("navy", "white", "blue"):
    export(theme)
export_text()
shutil.rmtree(work, ignore_errors=True)
