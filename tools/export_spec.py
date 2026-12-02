#!/usr/bin/env python3
"""spec（JSON のページを解く層）の、書けないページと端のページの答えを、ai-desktools の build_slides.py（Python）から書き出す。

usage: python3 tools/export_spec.py <ai-desktools の checkout> [<出力先>]
  ページごとに、止まるなら止める文、組めるなら解いた形・索引・警告（spec_page が出すものだけ）を fixtures/spec/cases.json に書く。
  目盛り（bar_ticks）・raw の書き換え（spec_from_deck・spec_upgrade）・早見表（spec_brief）・math.dist も書く。checkout は読むだけ。
  テーマは組み込みの navy、文節の切れ目はなし（PHRASES は空）。手元のフォルダのパスは <cwd>、assets は <assets> に置き換える。
"""
import inspect, json, math, os, random, shutil, sys, tempfile
from pathlib import Path

src = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "fixtures" / "spec").resolve()
scripts = src / "skills" / "build-slides" / "scripts"
sys.path.insert(0, str(scripts))
sys.dont_write_bytecode = True
os.environ["DESK_CONFIG"] = ""
work = Path(tempfile.mkdtemp(prefix="odo_spec_"))
(work / "desk.toml").write_text('[brand]\ncopyright = "© Example"\ncompany = "Example"\n')
os.chdir(work)

import build_slides as B  # noqa: E402

B.new_run = lambda: "r0"
ASSETS = str(src / "skills" / "build-slides" / "assets")
norm = lambda s: s.replace(ASSETS, "<assets>").replace(os.path.realpath(work), "<cwd>").replace(str(work), "<cwd>")
_warn = B.Deck.warn


def warn(self, msg):  # spec_page が出す警告だけを残す（Deck.text・Deck.page の警告は deck の受け持ち）
    if inspect.currentframe().f_back.f_code.co_name == "spec_page":
        self.spec_warnings.append(f"[p{len(self.slides)}] {msg}")
    _warn(self, msg)


B.Deck.warn = warn

T = lambda **k: {"type": "text", "text": "文字", **k}
C = lambda **k: {"type": "card", "head": "見出し", "text": "本文", **k}
P = lambda *body, **k: {"title": "見出し", "body": list(body), **k}
F = lambda h, *items: {"type": "frame", "h": h, "items": list(items)}
BX = lambda i, x, y, w=1.5, h=0.8, **k: {"type": "label", "id": i, "text": i, "x": x, "y": y, "w": w, "h": h, **k}

CASES = {
    # ---- 形（spec_check） ----
    "page unknown key": {"title": "t", "foo": 1},
    "page missing key": {"type": "cover", "title": "t"},
    "page wrong type": {"title": 3},
    "page unknown type": {"type": "poster", "title": "t"},
    "page not dict": [3],
    "element not dict": P("文字"),
    "element unknown type": P({"type": "chart"}),
    "element unknown key": P(T(foo=True)),
    "element missing key": P({"type": "text"}),
    "bad color hex": P(T(color="#FF0000")),
    "bad color name": P(T(fill="navy")),
    "bad enum": P(T(align="justify")),
    "bool for number": P(T(size=True)),
    "negative size": P(T(size=-1)),
    "float for int": P({"type": "list", "items": ["a"], "start": 1.5}),
    "x outside frame": P(T(x=1)),
    "h on row": P({"type": "row", "items": [T()], "h": 1}),
    "w on icon": P({"type": "icon", "name": "tabler:x", "w": 1}),
    "raw on row": P({"type": "row", "items": [T()], "raw": {"a": 1}}),
    "empty kids": P({"type": "stack", "items": []}),
    "band bad": {"title": "t", "band": {"text": "a", "foo": "b"}},
    "pages bad": {"apiVersion": "slides/v1", "kind": "deck", "name": "d", "pages": ["a.txt"]},
    "repr quotes": P(T(align="it's")),
    "repr nested": P({"type": "table", "rows": [["a", ["b"]]]}),
    "repr control": P(T(color="a\tb\x0b")),
    # ---- 記法 ----
    "mixed bullets": P(T(text="- 箇条\n地の文")),
    "bad page link": P(T(text="[次へ](#a/b)")),
    "page link ok": P(T(text="[次へ](#p_12.x) と [外](https://example.com/a_(b)) と {１２:大} と \\*")),
    "markup nest": P(T(text="**{32:48}** ***赤 [リンク](https://e.x)*** `code` a<br>b\nc")),
    "unicode word link": P(T(text="[次](#ページ２)")),
    # ---- 部品ごとの確かめ ----
    "stat markup": P({"type": "stat", "value": "{48:62}"}),
    "card shape without num": P(C(shape="round_rectangle")),
    "list two marks": P({"type": "list", "items": [{"text": "a", "icon": "x", "num": 1}]}),
    "list empty item": P({"type": "list", "items": ["***  ***"]}),
    "list bullets item": P({"type": "list", "items": ["- a\n- b"]}),
    "fit on text": P(T(w="fit")),
    "frame missing w": P(F(1, T(x=0, y=0))),
    "frame overflow": P(F(1, T(x=0, y=0.5, w=2, h=0.8))),
    "arrow in row": P({"type": "row", "items": [T(), {"type": "arrow", "from": "a", "to": "b"}]}),
    "row valign not last": P({"type": "row", "valign": "middle", "items": [C()]}, T()),
    "row valign in grid": P({"type": "grid", "cols": 1, "items": [{"type": "row", "valign": "middle", "items": [C()]}]}),
    "card text and items": P(C(items=[["a", "b"]])),
    "card item empty": P({"type": "card", "items": [["a", " "]]}),
    "card step markup": P({"type": "card", "step": 0.5, "items": [["a", "**b**"]]}),
    "card dark step": P({"type": "card", "fill": "NAVY", "step": 0.5, "items": [["a", "b"]]}),
    "card align without mark": P(C(align="center")),
    "card center middle": P(C(num=1, align="center", valign="middle")),
    "card two marks": P(C(num=1, icon="x")),
    "box no h": P({"type": "stack", "items": [{"type": "box", "fill": "PANEL"}]}),
    "lone text": P(F(2, {"type": "box", "fill": "PANEL", "x": 0, "y": 0, "w": 3, "h": 1}, T(x=0.2, y=0.2, w=2))),
    "image url no h": P({"type": "image", "src": "https://example.com/a.png"}),
    "image missing": P({"type": "image", "src": "nothere.png", "h": 1}),
    "duplicate id": P(T(id="a"), T(id="a")),
    "row widths count": P({"type": "row", "widths": [1, 2], "items": [T()]}),
    "row too narrow": P({"type": "row", "items": [T(w=6), T(w=6), T()]}),
    "list too narrow": P({"type": "row", "items": [T(w=11.5), {"type": "list", "items": ["a"]}]}),
    "raw unknown arg": P(T(raw={"foo": 1})),
    "raw ok": P(T(raw={"kind": "ELLIPSE", "gap": 4, "color": "SUB"}), {"type": "box", "h": 1, "raw": {"fill": "PANEL", "kind": "CAN"}}),
    # ---- 表 ----
    "table colspan over": P({"type": "table", "rows": [["a", "b"], [{"text": "c", "colspan": 3}]]}),
    "table rowspan over": P({"type": "table", "rows": [["a", "b"], [{"text": "c", "rowspan": 2}, "d"]]}),
    "table overlap": P({"type": "table", "rows": [["a", "b", "c"], [{"text": "c", "rowspan": 2}, {"text": "d", "colspan": 2}], ["e", "f", "g"]]}),
    "table short row": P({"type": "table", "rows": [["a", "b"], ["c"]]}),
    "table widths count": P({"type": "table", "rows": [["a", "b"]], "widths": [1, 2, 3]}),
    "table fills covered": P({"type": "table", "rows": [["a", "b"], [{"text": "c", "colspan": 2}]], "fills": [[2, 2, "PANEL"]]}),
    "table header many": P({"type": "table", "rows": [["a"]], "header": 2}),
    "table align count": P({"type": "table", "rows": [["a", "b"]], "align": ["left"]}),
    "table row_h count": P({"type": "table", "rows": [["a"], ["b"]], "row_h": [0.4]}),
    "table fills range": P({"type": "table", "rows": [["a"], ["b"]], "fills": [[3, "all", "RED_SOFT"]]}),
    "table cell bad key": P({"type": "table", "rows": [[{"text": "a", "bold": True}]]}),
    "table ok": P({"type": "table", "rows": [["項目", "値", "備考"], [{"text": "結合", "rowspan": 2, "fill": "NAVY"}, "- 1\n- 2", {"text": "**太字**", "align": "right"}],
                                            [{"text": "横", "colspan": 2, "color": "RED_TEXT"}], ["a", "b", "c"]],
                     "fills": [[1, "all", "PANEL"], ["all", 3, "RED_SOFT"]], "mono_cols": [2], "widths": [2, 1, 1], "row_h": [0.4, 0.4, 0.4, 0.4], "zebra": False, "borders": "grid"}),
    # ---- ガント ----
    "gantt cols markup": P({"type": "gantt", "cols": ["**1 月**"], "rows": [{"head": "a"}]}),
    "gantt head markup": P({"type": "gantt", "cols": ["1 月"], "rows": [{"head": "a<br>b"}]}),
    "gantt bar range": P({"type": "gantt", "cols": ["1", "2"], "rows": [{"head": "a", "bars": [{"from": 2, "to": 1}]}]}),
    "gantt bar 3 lines": P({"type": "gantt", "cols": ["1", "2"], "rows": [{"head": "a", "bars": [{"from": 1, "to": 2, "text": "a\nb\nc"}]}]}),
    "gantt mark at": P({"type": "gantt", "cols": ["1", "2"], "rows": [{"head": "a", "marks": [{"at": 4, "text": "x"}]}]}),
    "gantt mark newline": P({"type": "gantt", "cols": ["1", "2"], "rows": [{"head": "a", "marks": [{"at": 2, "text": "x\ny"}]}]}),
    "gantt today": P({"type": "gantt", "cols": ["1", "2"], "rows": [{"head": "a"}], "today": 3.5}),
    "gantt too many cols": P({"type": "gantt", "cols": [str(i) for i in range(40)], "rows": [{"head": "a"}]}),
    "gantt ok": P({"type": "gantt", "cols": ["10 月", "11 月", "12 月", "1 月"], "today": 2.5,
                   "rows": [{"head": "設計", "bars": [{"from": 1, "to": 2, "text": "要件と設計", "status": "done"}, {"from": 2, "to": 3, "text": "重なる", "status": "hot"}],
                             "marks": [{"at": 4.5, "text": "リリースの判定会議"}], "note": "補足"},
                            {"head": "移行", "bars": [{"from": 3, "to": 4, "text": "とても長いバーの文字が三行以上に折り返す", "status": "tbd"}], "marks": [{"at": 1, "text": "とても長い節目の言葉をここに置くと収まらない"}]}]}),
    # ---- 棒グラフ ----
    "bars series hot": P({"type": "bars", "items": [["a", [1, 2]]], "series": ["x", "y"], "hot": [1]}),
    "bars series dup": P({"type": "bars", "items": [["a", [1, 2]]], "series": ["x", " x"]}),
    "bars series newline": P({"type": "bars", "items": [["a", [1, 2]]], "series": ["x", "y"], "unit": "a\u2028b"}),
    "bars series vmax": P({"type": "bars", "items": [["a", [1, 2e15]]], "series": ["x", "y"]}),
    "bars stack no series": P({"type": "bars", "items": [["a", 1]], "stack": True}),
    "bars items count": P({"type": "bars", "items": [["a", [1]]], "series": ["x", "y"]}),
    "bars list no series": P({"type": "bars", "items": [["a", [1, 2]]]}),
    "bars hot range": P({"type": "bars", "items": [["a", 1]], "hot": [2, 3]}),
    "bars tent pair": P({"type": "bars", "items": [["a", 1]], "tentative": [[1, 1]]}),
    "bars hot and tent": P({"type": "bars", "items": [["a", 1], ["b", 2]], "hot": [2, 1], "tentative": [1, 2]}),
    "bars line horizontal": P({"type": "bars", "items": [["a", 1]], "horizontal": True, "line": {"values": [1]}}),
    "bars line count": P({"type": "bars", "items": [["a", 1]], "line": {"values": [1, 2]}}),
    "bars line bad key": P({"type": "bars", "items": [["a", 1]], "line": {"values": [1], "color": "RED"}}),
    "bars max int": P({"type": "bars", "items": [["a", 120]], "max": 100}),
    "bars max stack": P({"type": "bars", "items": [["a", [60, 50.5]]], "series": ["x", "y"], "stack": True, "max": 100}),
    "bars max threshold": P({"type": "bars", "items": [["a", 50]], "threshold": {"value": 150}, "max": 100}),
    "bars label newline": P({"type": "bars", "items": [["a", 1]], "label": "a\nb"}),
    "bars horizontal small": P({"type": "bars", "items": [["a", 1], ["b", 2]], "horizontal": True, "h": 0.6}),
    "bars horizontal narrow": P({"type": "row", "items": [{"type": "bars", "items": [["とても長い名前の項目", 1]], "horizontal": True}, T(w=10.5)]}),
    "bars vertical small": P({"type": "bars", "items": [["a", 1]], "h": 1, "line": {"values": [1], "label": "率"}}),
    "bars series thin": P({"type": "row", "items": [{"type": "bars", "items": [[str(i), [1, 2, 3, 4]] for i in range(12)], "series": ["a", "b", "c", "d"]}, T(w=10)]}),
    "bars threshold label wide": P({"type": "row", "items": [{"type": "bars", "items": [["a", 1]], "horizontal": True, "threshold": {"value": 1, "label": "とても長い直線の札の言葉"}}, T(w=10.5)]}),
    "bars decimals": P({"type": "bars", "items": [["a", 4], ["b", 4.3], ["c", 100.25]], "unit": " 分 ", "threshold": {"value": 90, "label": "目標"}}),
    "bars tiny": P({"type": "bars", "items": [["a", 1e-07], ["b", 2]], "ticks": True}),
    "bars thousands": P({"type": "bars", "items": [["a", 956217975835.8], ["b", 1234567]], "horizontal": True, "ticks": True, "unit": "円"}),
    "bars big ints": P({"type": "bars", "items": [["a", 12000000], ["b", 3500]], "ticks": True, "max": 15000000}),
    "bars stack sums": P({"type": "bars", "items": [["2024", [0.1, 0.2]], ["2025", [0.25, 0.5]], ["2026", [0, 0.0001]]], "series": ["国内", "海外"], "stack": True, "unit": "億円",
                          "threshold": {"value": 0.3, "label": "目標"}, "tentative": [3, [2, 1]]}),
    "bars grouped": P({"type": "bars", "items": [["2024", [10, 20, 30]], ["2025", [15, 25, 5]]], "series": ["A", "B", "C"], "unit": "件", "threshold": {"value": 18}, "ticks": True, "label": "件数"}),
    "bars line": P({"type": "bars", "items": [["Q1", 100], ["Q2", 140], ["Q3", 90], ["Q4", 160]], "hot": [4], "line": {"values": [12.5, 13, 9.75, 20], "unit": "%", "label": "率"},
                    "tentative": [3], "threshold": {"value": 120, "label": "計画"}}),
    "bars line flat": P({"type": "bars", "items": [["a", 1], ["b", 2]], "line": {"values": [5, 5]}}),
    "bars horizontal threshold": P({"type": "bars", "items": [["営業", 420], ["経理", 88], ["人事", 3]], "horizontal": True, "threshold": {"value": 90, "label": "上限"}, "hot": [1], "tentative": [3]}),
    "bars ticks": P({"type": "row", "items": [{"type": "bars", "items": [["a", 99.5]], "ticks": True}, {"type": "bars", "items": [["a", 7]], "ticks": True},
                                              {"type": "bars", "items": [["a", 90]], "ticks": True}, {"type": "bars", "items": [["a", 420]], "ticks": True, "max": 420}]}),
    "bars crowded ticks": P({"type": "row", "items": [{"type": "bars", "items": [["a", 1234567], ["b", 2]], "ticks": True, "horizontal": True}, T(w=9)]}),
    "bars label wrap": P({"type": "row", "items": [{"type": "bars", "items": [["名前がとても長い棒", 1], ["b", 2]], "label": "何の数かをとても長く書いて折り返す"}, T(w=9.5)]}),
    "bars legend wide": P({"type": "row", "items": [{"type": "bars", "items": [["a", [1, 2]]], "series": ["とても長い系列の名前", "もう一つの長い系列の名前"], "unit": "百万円"}, T(w=8)]}),
    # ---- 矢印 ----
    "arrow unknown id": P(F(2, BX("a", 0, 0), {"type": "arrow", "from": "a", "to": "b"})),
    "arrow bad side": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a.up", "to": "b.left"})),
    "arrow unknown id side": P(F(2, BX("a", 0, 0), {"type": "arrow", "from": "c.up", "to": "a"})),
    "arrow sided point": P(F(2, BX("a", 0, 0), {"type": "arrow", "from": "a.right", "to": [3, 0.4]})),
    "arrow one side": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a.right", "to": "b"})),
    "arrow sided route": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a.right", "to": "b.left", "route": "bent"})),
    "arrow offset bent": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "route": "bent", "offset": 0.1})),
    "arrow depth not u": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "depth": 0.3})),
    "arrow bent no anchor": P(F(2, BX("a", 0, 0, align="left"), BX("b", 3, 1), {"type": "arrow", "from": "a", "to": "b", "route": "bent"})),
    "arrow overlap": P(F(2, BX("a", 0, 0), BX("b", 1, 0.2), {"type": "arrow", "from": "a", "to": "b"})),
    "arrow offset out": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "offset": 0.5})),
    "arrow label_side no label": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "label_side": "top"})),
    "arrow num big": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "num": 100})),
    "arrow label side wrong": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "label": "x", "label_side": "left"})),
    "arrow side away": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a.left", "to": "b.right"})),
    "arrow side in away": P(F(2, BX("a", 0, 0), BX("b", 3, 1), {"type": "arrow", "from": "a.right", "to": "b.right"})),
    "arrow u same spot": P(F(2, BX("a", 0, 0), BX("b", 0, 1.2), {"type": "arrow", "from": "a.right", "to": "b.right"})),
    "arrow point frame out": P(F(2, BX("a", 0, 0), {"type": "arrow", "from": "a", "to": [20, 1]})),
    "arrow bent tight": P(F(2, BX("a", 0, 0), BX("b", 1.505, 1), {"type": "arrow", "from": "a", "to": "b", "route": "bent"})),
    "arrows ok": P(F(3.5, BX("a", 0, 0), BX("b", 3, 0), BX("c", 3, 1.5), BX("d", 6, 0.75, fill="NAVY"), {"type": "box", "id": "e", "x": 6, "y": 2.4, "w": 1.5, "h": 0.8, "fill": "PANEL"},
                       {"type": "arrow", "from": "a", "to": "b", "label": "**流れ**", "num": 1},
                       {"type": "arrow", "from": "a", "to": "c", "route": "bent", "label": "枝", "num": 2},
                       {"type": "arrow", "from": "b", "to": "d", "route": "bent"},
                       {"type": "arrow", "from": "c.right", "to": "d.bottom", "color": "RED"},
                       {"type": "arrow", "from": "a.bottom", "to": "e.left", "dash": True, "weight": 2},
                       {"type": "arrow", "from": [0, 3], "to": [2, 3], "head": False, "label": "点から点", "label_side": "bottom"},
                       {"type": "arrow", "from": "b", "to": "c", "offset": 0.2},
                       {"type": "arrow", "from": "c", "to": "b", "offset": -0.2})),
    "arrows u": P(F(3, BX("a", 0, 0), BX("b", 2.5, 0), BX("c", 5, 0), {"type": "box", "id": "hold", "x": 7, "y": 0, "w": 4.5, "h": 2.4, "line": "RULE"},
                    BX("p", 7.3, 0.3, w=1.2), BX("q", 9.2, 0.3, w=1.2),
                    {"type": "arrow", "from": "a", "to": "b"}, {"type": "arrow", "from": "b", "to": "c"},
                    {"type": "arrow", "from": "c.bottom", "to": "a.bottom", "label": "戻る", "num": 3},
                    {"type": "arrow", "from": "c.bottom", "to": "b.bottom", "color": "RED"},
                    {"type": "arrow", "from": "b.top", "to": "a.top", "depth": 0.3, "label": "上へ", "label_side": "bottom"},
                    {"type": "arrow", "from": "q.bottom", "to": "p.bottom", "label": "囲みの中"},
                    {"type": "arrow", "from": "p", "to": "q"})),
    "arrows u frame out": P(F(1.0, BX("a", 0, 0), BX("b", 2.5, 0), {"type": "arrow", "from": "b.bottom", "to": "a.bottom", "label": "外に出る"})),
    "arrows num crowded": P(F(2, BX("a", 0, 0), BX("b", 1.8, 0), BX("c", 0, 1), BX("d", 1.8, 1),
                              {"type": "arrow", "from": "a", "to": "b", "num": 1, "label": "長い札の言葉"}, {"type": "arrow", "from": "c", "to": "d", "num": 2},
                              {"type": "arrow", "from": [1.65, 0], "to": [1.65, 2], "head": False})),
    "arrows heads meet": P(F(2, BX("a", 0, 0), BX("b", 0, 1.2), BX("c", 3, 0.6), {"type": "arrow", "from": [2, 1], "to": "c"}, {"type": "arrow", "from": [2, 0.8], "to": [2.92, 1.0]})),
    "arrows diagonal": P(F(2, BX("a", 0, 0), BX("b", 3, 1), {"type": "arrow", "from": "a", "to": "b"})),
    "arrows bent single": P(F(2, BX("a", 0, 0), BX("b", 3, 1), {"type": "arrow", "from": "a", "to": "b", "route": "bent"})),
    "arrows over": P(F(2, BX("a", 0, 0), BX("m", 2, 0), BX("b", 4, 0), {"type": "arrow", "from": "a", "to": "b"})),
    "arrows label slope": P(F(2, BX("a", 0, 0), BX("b", 3, 1.2), {"type": "arrow", "from": [1.5, 0.4], "to": [3, 1.6], "label": "斜め"})),
    "arrows in a row": P(F(1, BX("a", 0, 0), BX("b", 2, 0), BX("c", 4, 0), {"type": "arrow", "from": "a", "to": "b"}, {"type": "arrow", "from": "b", "to": "c"})),
    "row arrows": P({"type": "row", "arrows": True, "items": [C(num=1), C(num=2), {"type": "label", "text": "札", "w": "fit"}]}),
    # ---- 置き方の警告 ----
    "body overflow": P(*[T(text="行 " * 40) for _ in range(12)], band="結論"),
    "body overflow source": {"title": "t", "body": [T(h=5)], "source": "[資料 1](https://example.com)"},
    "row num and text": P({"type": "row", "items": [{"type": "num", "n": 1}, T()]}),
    "row stacks uneven": P({"type": "row", "items": [{"type": "stack", "items": [C(text="短い"), T()]}, {"type": "stack", "items": [C(text="長い本文 " * 30), T()]}]}),
    "card h small": P(C(h=0.3), {"type": "stat", "value": "62", "unit": "%", "label": "割合", "sub": "補足", "h": 0.3}, {"type": "label", "text": "札", "h": 0.2}),
    "card pill": P({"type": "row", "items": [C(corner="pill"), C(text="長い " * 60)]}),
    "rectangle fill": P(T(fill="PANEL", shape="rectangle"), {"type": "label", "text": "札", "shape": "rectangle"} if False else T(fill="NAVY", shape="ellipse")),
    "partly overlap": P(F(2, BX("a", 0, 0), BX("b", 1, 0.5))),
    "box inset": P(F(2, {"type": "box", "x": 0, "y": 0, "w": 4, "h": 2, "fill": "PANEL"}, C(x=0.02, y=0.5, w=2), T(x=2.5, y=0.5, w=1))),
    "beside mark": P(F(2, {"type": "num", "n": 1, "x": 0, "y": 0.2}, T(x=0.5, y=0, w=3, text="見出しの文字"), {"type": "icon", "name": "tabler:x", "x": 0, "y": 1, "size": 0.36} if False else T(x=0.5, y=1.5, w=3))),
    "marked card tall": P(C(num=1, h=2.5), C(icon="tabler:database", h=2.5, valign="middle") if False else C(num=2, h=2.5, valign="top"), C(num=3, align="center", h=2)),
    "marked cards": P({"type": "grid", "cols": 3, "items": [C(num=1), C(num="12", shape="round_rectangle", size=14, head_size=16), C(fill="NAVY", text="- 濃い\n- 地"),
                                                         C(image="asset:gcp/bigquery.png", align="center"), {"type": "card", "num": 4}, C(num=5, valign="middle", text="本文 " * 20)]}),
    "cards plain": P({"type": "row", "widths": [1, 2], "items": [{"type": "card", "head": "見出し", "items": [["項目", "**説明**"], ["次", "説明 2"]]},
                                                               {"type": "card", "step": 0.6, "items": [["a", "b"], ["c", "d"]], "head_size": 14, "corner": "square"}]}),
    "list variety": P({"type": "list", "start": 3, "digits": 2, "size": "small", "shape": "round_rectangle", "gap": 0.1,
                       "items": ["本文だけ", {"head": "見出し", "text": "補足 ***強調***"}, {"num": "A", "text": "文字の番号"}, {"icon": "tabler:x", "head": "アイコン"} if False else {"num": -4, "head": "負の番号"},
                                 {"image": "asset:gcp/bigquery.png", "text": "画像"}]}),
    "list dark": {"type": "slide", "bg": "NAVY", "body": [{"type": "list", "fill": "OSS", "items": [{"head": "見出し", "text": "補足"}, "本文"]}]},
    "code and stat": P({"type": "row", "items": [{"type": "code", "text": "$ uv run a.py\n出力\n$ ls", "title": "zsh", "hot": [2]}, {"type": "stat", "value": "1,234", "unit": "件", "fill": "NAVY", "align": "center", "label": "件数"}]}),
    "label fit": P({"type": "row", "items": [{"type": "label", "text": "**札**<br>2 行目", "w": "fit", "mono": True}, {"type": "label", "text": "幅", "w": "fit", "bold": False, "size": 14}, T()]}),
    "text boxed": P(T(fill="PANEL", pad=0.05, align="right", spacing=150, para_gap=6, mono=True, bold=True, radius=0.2, line="RULE", dash=True, weight=2, valign="bottom", shape="round_rectangle")),
    "gantt last": P(T(), {"type": "gantt", "cols": ["1", "2", "3"], "rows": [{"head": "a", "bars": [{"from": 1, "to": 3}]}, {"head": "b"}]}, {"type": "arrow", "from": [0, 0], "to": [1, 0]}),
    "row valign middle": P({"type": "row", "valign": "middle", "items": [C(), C(text="長い " * 20)]}),
    "slide plain": {"type": "slide", "foot": False, "bg": "PANEL", "body": [T(text="{28:**大**}"), T(w=8)], "source": "出典: [a](https://e.x)", "speakerNotes": "メモ"},
    "component file": {"apiVersion": "slides/v1", "kind": "component", "type": "card", "head": "部品", "text": "1 つ", "w": 4},
    # ---- ファイル ----
    "file no apiVersion": {"kind": "page", "title": "t"},
    "file bad apiVersion": {"apiVersion": "slides/v9", "kind": "page", "title": "t"},
    "file bad kind": {"apiVersion": "slides/v1", "kind": "slide", "title": "t"},
    "file theme": {"apiVersion": "slides/v1", "kind": "theme"},
    "file missing": "nothere.json",
    "file top list": "list.json",
    "file deck": "deck.json",
    "file deck dup": "dup.json",
    **{f"file bad json {k}": k for k in ["bad_colon.json", "bad_value.json", "bad_comma.json", "bad_trailing.json", "bad_ctrl.json", "bad_unterminated.json", "bad_escape.json",
                                         "bad_u.json", "bad_extra.json", "bad_bom.json", "bad_lines.json", "bad_empty.json", "bad_key.json", "ok_escapes.json"]},
    # ---- float と int（JSON の 2.0 は Python の float） ----
    "float for pi": P({"type": "list", "items": ["a"], "start": 2.0}),
    "float in ints": P({"type": "code", "text": "a", "hot": [1, 2.0]}),
    "float h warning": P(C(h=0.5e0, text="長い本文 " * 20)),
    "float repr list": P(T(color=[1.0, 2, 1e-07, 1e16, 3.5])),
    "float max": P({"type": "bars", "items": [["a", 120.0]], "max": 1e2}),
    "float offset": P(F(2, BX("a", 0, 0), BX("b", 3, 0), {"type": "arrow", "from": "a", "to": "b", "offset": 1.0})),
    "float point": P(F(2, BX("a", 0, 0), {"type": "arrow", "from": "a", "to": [20.0, 1]})),
    "nan": P(T(size=float("nan"))),
    "infinity": P(T(size=float("inf"))),
}
RAW = {
    "bad_colon.json": '{"apiVersion": "slides/v1" "kind": "page"}',
    "bad_value.json": '{"apiVersion": "slides/v1", "kind": }',
    "bad_comma.json": '{"apiVersion": "slides/v1",\n "kind": "page"\n "title": "t"}',
    "bad_trailing.json": '{"apiVersion": "slides/v1", "kind": "page", "title": "t",}',
    "bad_ctrl.json": '{"title": "改\n行"}',
    "bad_unterminated.json": '{"title": "終わらない',
    "bad_escape.json": '{"title": "\\q"}',
    "bad_u.json": '{"title": "\\u12g4"}',
    "bad_extra.json": '{"apiVersion": "slides/v1", "kind": "page", "title": "t"}}',
    "bad_bom.json": '\ufeff{"apiVersion": "slides/v1", "kind": "page", "title": "t"}',
    "bad_lines.json": '{\n  "apiVersion": "slides/v1",\n  "kind": "page",\n  "body": [\n    {"type": "text", "text": "あいう"},\n  ]\n}',
    "bad_empty.json": '',
    "bad_key.json": "{'title': 't'}",
    "ok_escapes.json": '{"apiVersion": "slides/v1", "kind": "page", "title": "\\u3042\\ud83d\\ude00\\/\\"\\t", "body": [{"type": "text", "text": "a", "size": 11.0, "__proto__": 1}]}',
}
FILES = {
    "list.json": [{"title": "t"}],
    "deck.json": {"apiVersion": "slides/v1", "kind": "deck", "name": "d", "pages": ["p1.json", "sub/p2.json"]},
    "p1.json": {"apiVersion": "slides/v1", "kind": "page", "title": "1 枚目", "body": [T(text="[2 枚目](#p2)")]},
    "sub/p2.json": {"apiVersion": "slides/v1", "kind": "page", "title": "2 枚目", "lead": "リード"},
    "dup.json": {"apiVersion": "slides/v1", "kind": "deck", "name": "d", "pages": ["p1.json", "p1.json"]},
}
for name, o in FILES.items():
    (work / name).parent.mkdir(parents=True, exist_ok=True)
    (work / name).write_text(json.dumps(o, ensure_ascii=False))
for name, t in RAW.items():
    (work / name).write_text(t)


def run(page):
    B.PHRASES.clear()
    d = B.Deck("cases")
    d.spec_warnings = []
    r = {"ok": True, "error": None}
    try:
        d.spec(page)
    except SystemExit as x:
        r = {"ok": False, "error": norm(str(x.code))}
    r["warnings"] = [norm(w) for w in d.spec_warnings]
    if r["ok"]:
        r["resolved"] = json.loads(norm(json.dumps(d.resolved, ensure_ascii=False)))
        r["index"] = [d.spec_index.get(s, []) for s in d.slides]
        r["hits"] = B.spec_out_hits(d)
        r["page_names"] = sorted(d.page_names)
    return r


cases = [{"name": k, "src": v, **run(v)} for k, v in CASES.items()]
where_d = B.Deck("where")
where_d.spec_warnings = []
where_d.spec({"title": "見出しの文", "body": [T(text="同じ文で始まる部品"), T(text="同じ文で始まる部品 2"), T(text="別の<br>改行のある文")]})
where = B.spec_where(where_d)
hits = ["p1: 「同じ文で始まる部品」が…", "p1: 「別の改行のある文」", "p1: 「見出し の文 / ほか」", "p2: 「同じ」", "p0: 「見出し」", "p1 「なし」", "p1: 「…別の改…」", "p１: 「別の」"]
wheres = [[h, where(h)] for h in hits]

tops = [1, 2, 3, 5, 7, 9, 10, 12, 15, 20, 25, 30, 42, 50, 60, 64, 75, 90, 99.5, 100, 101, 120, 150, 180, 200, 250, 333, 420, 500, 999, 1000, 1234, 0.3, 0.07, 0.125, 1e-07,
        2.5, 3.75, 1e15, 4e15, 123456789, 0.1 + 0.2, 7.000000000000001]
ticks = [[t, o, B.SpecPage.bar_ticks(t, o)] for t in tops for o in (False, True)]

froms = [["text", "align", "CENTER"], ["text", "valign", "BOTTOM"], ["text", "shape", "ELLIPSE"], ["box", "shape", "CAN"], ["text", "color", "DARK1"], ["text", "color", "303F47"],
         ["text", "fill", "PANEL"], ["text", "fill", "123456"], ["card", "corner", "pill"], ["table", "align", ["START", "END"]], ["table", "align", ["left", "right"]], ["text", "size", 0],
         ["arrow", "weight", 2], ["label", "w", "fit"], ["nope", "w", 1], ["text", "nope", 1], ["image", "alt", 3]]
froms = [[k, key, v, B.spec_from_deck(k, key, v)] for k, key, v in froms]

up = {"apiVersion": "slides/v1", "kind": "page", "title": "t", "body": [T(raw={"kind": "ELLIPSE", "gap": 4.0, "wide": True}), {"type": "row", "items": [{"type": "box", "h": 1.0, "raw": {"fill": "DARK1", "radius": 1.0}}]},
                                                                      T(align="left", raw={"align": "END"}, size=1e1)]}
up_in = json.dumps(up, ensure_ascii=False)
(work / "up.json").write_text(up_in)
import contextlib, io  # noqa: E402
with contextlib.redirect_stdout(io.StringIO()) as said:
    n = B.spec_upgrade([str(work / "up.json")])
upgrade = {"in": up_in, "n": n, "out": (work / "up.json").read_text(), "said": norm(said.getvalue())}

random.seed(7)
dists = []
for _ in range(500):
    p = [round(random.uniform(-14, 14), random.choice([2, 4, 17])) for _ in range(2)]
    q = [round(random.uniform(-14, 14), random.choice([2, 4, 17])) for _ in range(2)]
    dists.append([p, q, math.dist(p, q)])

out.mkdir(parents=True, exist_ok=True)
dump = lambda name, o: (out / name).write_text(json.dumps(o, ensure_ascii=False, indent=1) + "\n")
dump("cases.json", cases)
dump("files.json", {"json": FILES, "raw": RAW})
dump("misc.json", {"where": wheres, "ticks": ticks, "from_deck": froms, "upgrade": upgrade, "dist": dists, "brief": B.spec_brief()})
print(len(cases), "cases,", sum(not c["ok"] for c in cases), "stop,", sum(bool(c["warnings"]) for c in cases), "with warnings", file=sys.stderr)
shutil.rmtree(work, ignore_errors=True)
