#!/usr/bin/env python3
"""ai-desktools の lint.py（Python）の指摘を、TS の lint（packages/slides/src/lint.ts）と比べる見本として書き出す。

usage: python3 tools/export_lint.py <ai-desktools の checkout> [<出力先>]
  見本は presentations.get の JSON: fixtures/python/<テーマ>/local.json（正常な見本）と、ここで組む異常の見本（cases.json・chapters.json）。
  それぞれに lint_slides をかけ、規則の名前ごとの指摘（hits）と、基準に届かない色の組（contrast）を fixtures/lint/python/<名前>.json に書く。
  文節（BudouX）とワークスペースの点検は呼ばない（TS に移していない規則なので）。checkout は読むだけ。
"""
import contextlib, io, json, os, re, sys, tempfile
from pathlib import Path

src = Path(sys.argv[1]).resolve()
root = Path(__file__).resolve().parent.parent
out = Path(sys.argv[2] if len(sys.argv) > 2 else root / "fixtures" / "lint").resolve()
sys.path.insert(0, str(src / "skills" / "build-slides" / "scripts"))
sys.dont_write_bytecode = True
os.environ["DESK_CONFIG"] = ""
work = Path(tempfile.mkdtemp(prefix="odo_lint_"))
(work / "desk.toml").write_text('[brand]\ncopyright = "© Example"\ncompany = "Example"\n')
(work / "build").mkdir()
os.chdir(work / "build")

import lint as L  # noqa: E402

L.segment = lambda texts: None  # 文節の点検（PHRASE_BREAK）は TS に移していない
L.workspace_checks = lambda *a: 0
EMU, INS = L.EMU, L.INS
rgb = lambda h: {"red": int(h[0:2], 16) / 255, "green": int(h[2:4], 16) / 255, "blue": int(h[4:6], 16) / 255}
SCHEME = [{"type": k, "color": rgb(v)} for k, v in (("DARK1", "1B3139"), ("LIGHT1", "F9F7F4"), ("ACCENT1", "303F47"), ("ACCENT2", "00A972"),
                                                    ("ACCENT4", "FFAB00"), ("ACCENT5", "618794"), ("HYPERLINK", "FF3621"))]
NAVY, OAT = {"themeColor": "DARK1"}, {"rgbColor": rgb("F9F7F4")}
seq = iter(range(1, 10 ** 6))


def box(x, y, w, h):
    return {"size": {"width": {"magnitude": w * EMU, "unit": "EMU"}, "height": {"magnitude": h * EMU, "unit": "EMU"}},
            "transform": {"scaleX": 1, "scaleY": 1, "translateX": x * EMU, "translateY": y * EMU, "unit": "EMU"}}


def shape(text, x=0.6, y=2, w=(120 + 2 * INS) / 72, h=0.6, size=12, font=L.FONT, color=None, fill=None, link=None, bullet=False, bold=False, kind="TEXT_BOX"):
    """lint.py の selftest の shape と同じ形の文字の枠。text は段落の並び（段落の中の改行は \\v）。"""
    els = []
    for t in text:
        st = {"fontFamily": font, "fontSize": {"magnitude": size, "unit": "PT"}} | ({"bold": True} if bold else {})
        if link:
            st["link"] = {"url": link}
        if color:
            st["foregroundColor"] = {"opaqueColor": color}
        els += [{"paragraphMarker": {"style": {}} | ({"bullet": {"listId": "b"}} if bullet else {})}, {"textRun": {"content": t + "\n", "style": st}}]
    sp = {"shapeBackgroundFill": {"solidFill": {"color": fill}}} if fill else {}
    return {"objectId": f"e{next(seq)}", **box(x, y, w, h), "shape": {"shapeType": kind, "text": {"textElements": els}, "shapeProperties": sp}}


def rect(x, y, w, h, fill=None):
    sp = {"shapeBackgroundFill": {"solidFill": {"color": fill}}} if fill else {}
    return {"objectId": f"r{next(seq)}", **box(x, y, w, h), "shape": {"shapeType": "RECTANGLE", "shapeProperties": sp}}


def line(x, y, w, arrow=True):
    lp = {"endArrow": "FILL_ARROW"} if arrow else {}
    return {"objectId": f"l{next(seq)}", "line": {"lineProperties": lp}, "size": {"width": {"magnitude": 3e6, "unit": "EMU"}, "height": {"magnitude": 3e6, "unit": "EMU"}},
            "transform": {"scaleX": w * EMU / 3e6, "translateX": x * EMU, "translateY": y * EMU, "unit": "EMU"}}


title = lambda t="見出し": shape([t], y=0.62, size=24, w=12, h=0.5, bold=True)


def deck(pages):
    """pages は (地の色, [要素], ノート) の並び。"""
    sl = [{"objectId": f"s{k}", "pageElements": els, "pageProperties": {"pageBackgroundFill": {"solidFill": {"color": bg}}},
           "slideProperties": {"masterObjectId": "m", "notesPage": {"notesProperties": {"speakerNotesObjectId": f"n{k}"},
                                                                     "pageElements": [shape([note]) | {"objectId": f"n{k}"}] if note else []}}}
          for k, (bg, els, note) in enumerate(pages)]
    return {"title": "lint の見本", "pageSize": {"width": {"magnitude": 12192000, "unit": "EMU"}, "height": {"magnitude": 6858000, "unit": "EMU"}},
            "masters": [{"objectId": "m", "pageProperties": {"colorScheme": {"colors": SCHEME}}}], "layouts": [], "slides": sl}


def cases():
    """規則ごとに当たる見本。1 枚目は表紙でなく、14 枚に扉がない（デッキ全体の規則も当てる）。"""
    src = lambda t="出典：社内の集計", link="https://example.com/report": shape([t], y=6.68, w=12, h=0.3, size=11, link=link)
    foot = lambda t, size=9: shape([t], y=7.08, w=9, h=0.3, size=size)
    pages = [
        (OAT, [title("見出しに句点を書いた。"), shape(["TODO ここに書く"], y=2), shape(["売上が 40% 伸びた"], y=3)], "TODO ノートの残り"),
        (OAT, [title("確かめてください"), shape(["項目です。", "項目"], y=2, w=6, h=1, bullet=True), src(link=None)], None),
        (OAT, [title(), src("出典：フィード", "https://status.example.com/rss/ec2.rss"), shape(["手で改行した\v（括弧の前）"], y=2, w=6),
               shape(["97"], y=3, w=3, h=1, size=40)], None),
        (OAT, [title(), shape(["Arial の文字"], y=2, w=6, font="Arial"), shape(["# 名前"], y=2.6, w=6, font=L.MONO_DEFAULT),
               shape(["できた✅"], y=3.2, w=6), shape(["A — B"], y=3.8, w=6), shape(["効果を最大化する"], y=4.4, w=6),
               shape(["取り込み1 日"], y=5, w=6), shape(["これ 、それ"], y=5.6, w=6)], None),
        (OAT, [title(), shape(["小さい字"], y=2, size=9), shape(["塗りの中の小さい字"], y=3, w=4, size=8, fill=NAVY, color={"rgbColor": rgb("FFFFFF")}),
               foot("© Example", 8), shape(["資料名｜Internal Only"], y=7.08, x=9.5, w=3.5, h=0.3, size=9)], None),
        (OAT, [title(), shape(["赤の上の細字"], y=2, w=4, size=11, color={"rgbColor": rgb("FFFFFF")}, fill={"rgbColor": rgb("FF3621")}),
               shape(["淡い文字"], y=3, w=4, size=12, color={"themeColor": "ACCENT5"})], None),
        (OAT, [title(), rect(0.6, 2, 1.5, 0.46), rect(3.6, 2, 2, 0.46), line(2.18, 2.31, 1.34),
               rect(0.6, 3.5, 4, 0.6, NAVY), rect(5, 3.5, 4, 0.6, NAVY), line(0.6, 4.2, 8.4), rect(0.6, 4.3, 4, 0.6, NAVY), rect(5, 4.3, 4, 0.6, NAVY)], None),
        (OAT, [title(), shape(["あ" * 15], y=2, h=0.4), shape(["本文"], y=2.35, w=3, h=0.4)], None),
        (OAT, [shape(["あ" * 40], y=0.62, size=24, w=12, h=0.5, bold=True), shape(["い" * 80], y=1.2, w=12, h=0.4), shape(["本文の行"] * 9, y=2, w=6, h=3)], None),
        (OAT, [title(), rect(12.5, 2, 2, 1, NAVY), shape(["塗りの箱からはみ出す字"] * 6, y=3, w=3, h=0.5, fill={"rgbColor": rgb("FFFFFF")})], None),
        *[(OAT, [title(t)], None) for t in ("問い合わせが、3 割減っている", "夜間の処理が、半分になった", "移行は、12 月に終える", "費用は、1 割下がる")],
    ]
    return deck(pages)


def chapters():
    """表紙・扉・章の見本: 扉のあとが 1 枚だけの章と、1 枚もない章。"""
    return deck([(NAVY, [title("表紙")], None), (NAVY, [title("第 1 章")], None), (OAT, [title("本文")], None), (NAVY, [title("第 2 章")], None)])


def export(name, p):
    r, o = L.Report(), io.StringIO()
    with contextlib.redirect_stdout(o):
        hard = L.lint_slides(p, r, "差し替え用" in p.get("title", ""))
    text = o.getvalue()
    low = text[text.index("== コントラスト"):].splitlines()[1:]
    pairs = [m.groups() for x in low if (m := re.match(r"(\w{6}) / (\w{6})  ([\d.]+)（基準 ([\d.]+)）  (\d+) か所", x))]
    res = {"hard": hard, "hits": {k: v for k, v in sorted(r.hits.items()) if v},
           "contrast": [[fg, bg, float(need), int(n)] for fg, bg, _, need, n in pairs]}
    (out / "python" / f"{name}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n")
    print(name, sum(map(len, res["hits"].values())), "hits", file=sys.stderr)


(out / "python").mkdir(parents=True, exist_ok=True)
for name, p in (("cases", cases()), ("chapters", chapters())):
    (out / f"{name}.json").write_text(json.dumps(p, ensure_ascii=False, indent=1) + "\n")
    export(name, p)
for theme in ("navy", "white", "blue"):
    export(theme, json.loads((root / "fixtures" / "python" / theme / "local.json").read_text()))
