#!/usr/bin/env python3
"""template の作業（packages/slides/src/template.ts と theme.ts の theme_reqs・theme_diff・deck_parts）の見本を書き出す。

usage: python3 tools/export_template.py <ai-desktools の checkout> [<出力先>]
  組み込みのテーマごとに、見本のデッキ（specimen。ID の先頭は r0、日付は 2026-01-01）の要求とノート、
  masters の見本と、色・書体・目印を変えたマスターでの theme_reqs・theme_diff（止まるなら文）を書く。
  ほかに styles・check・shift・fix・audit の答え。Google は呼ばない。checkout は読むだけ。
"""
import contextlib, copy, io, json, os, sys, tempfile, types
from pathlib import Path

src = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "fixtures" / "template").resolve()
sys.path.insert(0, str(src / "skills" / "build-slides" / "scripts"))
sys.dont_write_bytecode = True
os.environ["DESK_CONFIG"] = ""

work = Path(tempfile.mkdtemp(prefix="odo_export_template_"))
(work / "desk.toml").write_text('[brand]\ncopyright = "© Example"\ncompany = "Example"\n')
os.chdir(work)

import build_slides as B  # noqa: E402
import template as T  # noqa: E402

B.new_run = lambda: "r0"
T.time = types.SimpleNamespace(strftime=lambda f: "2026-01-01")
out.mkdir(parents=True, exist_ok=True)
dump = lambda name, o: (out / name).write_text(json.dumps(o, ensure_ascii=False, indent=1) + "\n")
EMU = B.EMU


def err(f):
    try:
        return {"value": f()}
    except SystemExit as e:
        return {"error": str(e)}


def deck_out(d):
    return {"reqs": d.reqs, "notes": d.notes, "slides": d.slides, "images": d.images, "warnings": d.warnings}


# ---- 見本のデッキ ----
specimen = {}
for name in T.theme_names():
    B.VARIANTS.clear()
    specimen[name] = deck_out(T.specimen(name, T.theme(name)))
tv = {**T.theme("navy"), "cover": [{"layout": "Title A", "w": 7.08, "tone": "light"}, {"layout": "Title B", "tone": "dark"}],
      "section": [{"layout": "Sec A", "tone": "accent"}]}
B.use_layouts(B.theme_pages("navy", tv))
origin = ("ページの大きさとマスターは", ("元のテンプレート", {"link": "https://docs.google.com/presentation/d/BASE/edit"}))
specimen["navy+variants"] = {"theme": tv, "origin": origin, **deck_out(T.specimen("navy", tv, origin))}
B.VARIANTS.clear()
dump("specimen.json", specimen)
dump("phrases.json", {k: sorted(v) if v is not None else None for k, v in sorted(B.PHRASES.items())})


# ---- theme_reqs・theme_diff・deck_parts ----
def changed(p, colors=False, font=False, nomark=False):
    p = copy.deepcopy(p)
    if colors:
        for c in p["masters"][0]["pageProperties"]["colorScheme"]["colors"]:
            if c["type"] in ("DARK1", "ACCENT5"):
                c["color"] = {"red": 0.2, "green": 0.4, "blue": 0.6}
    for pg in p["masters"] + p["layouts"]:
        for e in pg.get("pageElements", []):
            if font:
                for te in e["shape"]["text"]["textElements"]:
                    te["textRun"]["style"]["fontFamily"] = "M PLUS 2"
            if nomark and pg in p["masters"] + p["layouts"][:1]:
                e.pop("description", None)
    return p


def case(name, t, p):
    parts = B.deck_parts(p)
    return {"t": t, "p": p, "diff": err(lambda: B.theme_diff(name, t, p)), "reqs": B.theme_reqs(name, t, *parts),
            "parts": [parts[0]["objectId"], parts[1]["objectId"] if parts[1] else None, {k: [l["objectId"] for l in v] for k, v in parts[2].items()}]}


masters = {}
for name in ("navy", "white", "blue"):
    t = T.theme(name)
    p = B.theme_pages(name, t)
    cs = {"same": case(name, t, p)}
    for k, kw in (("colors", {"colors": True}), ("font", {"font": True}), ("nomark", {"nomark": True}), ("all", {"colors": True, "font": True, "nomark": True})):
        cs[k] = case(name, t, changed(p, **kw))
    tc = {**t, "cover": [{"layout": "Title A", "w": 7.08, "tone": "light"}, {"layout": "Title B", "tone": "dark"}], "section": [{"layout": "Sec A", "tone": "accent"}]}
    pc = B.theme_pages(name, tc)
    cs["extras"] = case(name, tc, pc)
    cs["extras-colors"] = case(name, tc, changed(pc, colors=True))
    cs["patterns"] = case(name, tc, p)  # 表紙・扉のパターンが違う
    cs["bare"] = case(name, {**t, "NAVY": "000000", "cover": [{"layout": "c"}]}, B.theme_pages(name, {**t, "cover": [{"layout": "c", "tone": "dark"}]}))
    cs["blankless"] = case(name, t, {**p, "layouts": []})
    masters[name] = cs
dump("masters.json", masters)

# ---- styles（selftest の入力と、置き物の左端を寄せる表紙） ----
visual = T.read_theme(B.BUILTIN_THEMES / "navy.json")
company = {"description": "company", "NAVY": "1B3139", "BG": "FFFFFF", "RED_ON_NAVY": "FF5F46", "PANEL": "EEEDE9", "NAVY_BLOCK": "1B5162", "GA": "00A972",
           "RED_TEXT": "D61400", "PREVIEW": "FFAB00", "SUB": "506F7A", "OSS": "4359FF", "RED": "FF3621"}
sn = {"shape": {"placeholder": {"type": "SLIDE_NUMBER"}}}
master = {"objectId": "m", "pageElements": [{"objectId": "n", "size": {"width": {"magnitude": EMU}, "height": {"magnitude": EMU}}, **sn}]}
lay = lambda i, m, *els, name="": {"objectId": i, "layoutProperties": {"masterObjectId": m, "displayName": i, "name": name}, "pageElements": list(els)}
box = lambda x, y, w, h, **k: {"objectId": f"e{x}{y}", "transform": {"translateX": x * EMU, "translateY": y * EMU, "scaleX": 1, "scaleY": 1},
                               "size": {"width": {"magnitude": w * EMU}, "height": {"magnitude": h * EMU}}, **k}
copy_ = box(0.8, 7.0, 4, 0.2, shape={"text": {"textElements": [{"textRun": {"content": "© 2026"}}]}})
head = {**box(0.83, 1.3, 6.75, 2.6), "objectId": "t", "shape": {"placeholder": {"type": "CENTERED_TITLE"}}}
bg = lambda c: {"pageProperties": {"pageBackgroundFill": {"solidFill": {"color": c}}}}
cov = {**lay("c", "b", {**sn, **box(12, 7, 1, 0.3)}, head, box(0, 0, 13.33, 7.5), box(10.6, 3.15, 1.9, 1.7), copy_), **bg({"themeColor": "DARK2"})}
white = {"objectId": "m", **bg({"rgbColor": {"red": 1, "green": 1, "blue": 1}})}
ext = {"cover": [lay("w", "b", {**sn, **box(12.1, 7, 1, 0.3)}), cov]}
mc = T.measured({**company, "cover": [{"layout": "w"}, {"layout": "c"}]}, {**master, **white}, ext)
logo = box(0.83, 0.67, 2.8, 0.44)
sec = lay("s", "b", {**sn, **box(12, 7, 1, 0.3), "objectId": "sn2"}, head, logo, box(10.6, 3.15, 1.9, 1.7), box(0.83, 5.2, 12.5, 2.3))
ext2 = {"cover": [lay("w", "b", {**sn, **box(12.1, 7, 1, 0.3)}), cov], "section": [sec]}
ms = T.measured({**company, "cover": [{"layout": "w"}, {"layout": "c"}], "section": [{"layout": "s"}]}, {**master, **white}, ext2)
num = {**sn, "objectId": "n", "size": {"width": {"magnitude": EMU}, "height": {"magnitude": EMU}}}
cases = [("visual", visual, master, {"pageElements": []}, None), ("company", mc, {**master, **white}, {"pageElements": []}, ext),
         ("visual", visual, {"objectId": "b"}, {"pageElements": [num]}, None), ("company", ms, {**master, **white}, lay("bl", "b", {**sn, **box(12.3, 7, 0.8, 0.3), "objectId": "bn"}), ext2)]
dump("styles.json", [{"name": n, "t": t, "master": m, "blank": b, "extras": e, "measured": T.measured(t, m, e), "out": T.styles(n, t, m, b, e)} for n, t, m, b, e in cases])

# ---- check・shift・fix ----
checks = {}
dark = {**T.palette(visual)}
for name, t in [*((n, T.theme(n)) for n in T.theme_names()), ("company", company), ("company-sub", {**company, "SUB": "618794"}),
                ("bad", {**visual, "NAVY": "6A7F87", "RED_ON_NAVY": "B22222", "TEXT": "8A8A8A", "section": [{"layout": "a", "tone": "light"}, {"layout": "b", "tone": "accent"}]})]:
    f = io.StringIO()
    with contextlib.redirect_stdout(f):
        ok = T.check(name, t)
    checks[name] = {"t": t, "ok": ok, "out": f.getvalue()}
colors = ["FFFFFF", "000000", "1B3139", "F9F7F4", "FF5F46", "EEEDE9", "303F47", "00A972", "CC2B17", "FFAB00", "5A6F77", "2272B4", "FF3621",
          "618794", "4A5A70", "5A6E8C", "1F6FB2", "B22222", "3E5159", "8A8A8A", "6A7F87", "FF6308", "808080", "123456", "ABCDEF"]
shifts = [[a, b, need, T.shift(a, b, need)] for a in colors for b in colors[::3] for need in (3.0, 4.5)]
fixes = []
for over in ({}, {"DARK1": "1F6FB2", "DARK2": "B22222"}, {"6B8089": "3E5159"}, {"37352F": "8A8A8A"}, {"DARK1": "6A7F87"}, {"ACCENT5": "618794"},
             {"LIGHT1": "000000", "DARK1": "1A1A1A"}, {"HYPERLINK": "FF6308", "ON_RED": "FFFFFF"}):
    P = {**T.palette(visual), **over}
    for pairs in ("default", "all"):
        ps = T.PAIRS + [T.DIVIDER["dark"]] if pairs == "default" else T.PAIRS + list(T.DIVIDER.values())
        F, o = T.fix(P, ps)
        fixes.append({"T": P, "pairs": pairs, "F": F, "out": o})
dump("colors.json", {"checks": checks, "shifts": shifts, "fixes": fixes})

# ---- audit（presentations.get の代わりに p を返す） ----
p_audit = {"title": "元のテンプレート", "pageSize": {"width": {"magnitude": 9144000}, "height": {"magnitude": 5143500}},
           "masters": [{"objectId": "b", "masterProperties": {"displayName": "Main"}, "pageProperties": {"colorScheme": {"colors": [
               {"type": "DARK1", "color": {"red": 0.1, "green": 0.2, "blue": 0.3}}, {"type": "LIGHT1", "color": {"red": 1, "green": 1, "blue": 1}},
               {"type": "ACCENT1", "color": {"red": 0.9, "green": 0.3}}]}},
                        "pageElements": [{"objectId": "mt", "shape": {"placeholder": {"type": "TITLE"}, "text": {"textElements": [
                            {"paragraphMarker": {}}, {"textRun": {"content": "\n", "style": {"fontFamily": "Arial", "fontSize": {"magnitude": 28, "unit": "PT"}}}}]}}}]},
                       {"objectId": "x", "masterProperties": {"displayName": "Other"}}],
           "layouts": [lay(B.BLANK, "b", sn), lay("Title", "b", sn, {"shape": {"placeholder": {"type": "TITLE"}, "text": {"textElements": [
               {"paragraphMarker": {}}, {"textRun": {"content": "\n", "style": {"fontFamily": "Noto Sans JP", "fontSize": {"magnitude": 40.5, "unit": "PT"}}}}]}}}), lay("x1", "x")],
           "slides": [{"slideProperties": {"masterObjectId": "b"}, "pageElements": [{"elementGroup": {"children": [
               {"objectId": "g1", "shape": {"text": {"textElements": [{"paragraphMarker": {}}, {"textRun": {"content": "日本語の文\n", "style": {"fontFamily": "Hiragino Sans"}}}]}}}]}},
               {"objectId": "tb", "table": {"tableRows": [{"tableCells": [{"text": {"textElements": [{"paragraphMarker": {}}, {"textRun": {"content": "English\n"}}]}}]}]}}]}]}
T.request = lambda *a, **k: p_audit
f = io.StringIO()
with contextlib.redirect_stdout(f):
    T.audit("https://docs.google.com/presentation/d/AUDIT/edit")
dump("audit.json", {"p": p_audit, "out": f.getvalue()})
print("template fixtures:", out, file=sys.stderr)
