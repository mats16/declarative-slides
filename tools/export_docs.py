#!/usr/bin/env python3
"""ai-desktools の docs.py（Python）の出力を、d2docs と比べるための見本として書き出す。

usage: python3 tools/export_docs.py <ai-desktools の checkout> [<出力先>]
  fixtures/docs/samples/*.md を一時のワークスペースの build/ に写し、doc.md ごとに
  塊（blocks）・警告・照合の形（canon_doc）と、build が送る要求（batchUpdate の並び）を書く。
  Google は呼ばない（request・carry・stamp を差し替える。返す値は packages/docs/test/fake.ts と同じ決め方）。
  mermaid の図は、描かずに幅 80 mm の仮の PNG にする。checkout は読むだけ。
"""
import contextlib, hashlib, io, json, os, shutil, sys, tempfile
from pathlib import Path

src = Path(sys.argv[1]).resolve()
root = Path(__file__).resolve().parent.parent
out = Path(sys.argv[2] if len(sys.argv) > 2 else root / "fixtures" / "docs" / "python").resolve()
samples = root / "fixtures" / "docs" / "samples"
sys.path.insert(0, str(src / "skills" / "build-docs" / "scripts"))
sys.dont_write_bytecode = True
os.environ["DESK_CONFIG"] = ""

work = Path(tempfile.mkdtemp(prefix="odo_docs_"))
(work / "desk.toml").write_text('[brand]\ncopyright = "© Example"\ncompany = "Example"\nlogo = "https://example.com/logo.png"\n')
(work / "themes" / "docs").mkdir(parents=True)
for f in (samples / "themes").glob("*.json"):
    shutil.copy(f, work / "themes" / "docs" / f.name)
shutil.copytree(samples, work / "build", ignore=shutil.ignore_patterns("themes"))
os.chdir(work / "build")

import docs as D  # noqa: E402
import gapi  # noqa: E402

DEFAULTS = {k: getattr(D, k) for k in ("PAGE_MM", "MARGIN_TB_MM", "MARGIN_LR_MM", "TEXT_MM", "TABLE_HEAD", "SCALE", "FONT", "MONO", "HEAD", "TEXT", "SUB", "RULE", "PANEL", "RED_TEXT")}
STYLES = dict(D.STYLES)
MM_PX = round(80 / 25.4 * 96 * D.MERMAID_SCALE)  # 仮の mermaid の図の幅（画素）


def fake_mermaid(code):
    p = os.path.join(D.MERMAID_DIR, hashlib.sha1(code.encode()).hexdigest()[:12] + ".png")
    os.makedirs(D.MERMAID_DIR, exist_ok=True)
    open(p, "wb").write(b"\x89PNG\r\n\x1a\n" + bytes(8) + MM_PX.to_bytes(4, "big"))
    return p


def fake_api():
    """batchUpdate を順に貯め、読み取りには決まった形を返す（fake.ts と同じ）。"""
    st = {"batches": [], "table": None}

    def request(method, url, body=None, **_):
        if url.endswith(":batchUpdate"):
            reqs = body["requests"]
            st["batches"].append(reqs)
            for r in reqs:
                if "insertTable" in r:
                    at = r["insertTable"]["location"]["index"]
                    cap = next((x["insertText"]["text"] for x in reqs if "insertText" in x and x["insertText"]["location"]["index"] == at), "")
                    st["table"] = (at + 1 + gapi.u16(cap), r["insertTable"]["rows"], r["insertTable"]["columns"])
            return {"replies": [{"createFooter": {"footerId": "f1"}}]} if reqs and "createFooter" in reqs[0] else {}
        if "body(content(endIndex))" in url:
            return {"body": {"content": [{"endIndex": 1}, {"endIndex": 10}]}}
        if "tableCells" in url:
            s, nr, nc = st["table"]
            rows = [{"tableCells": [{"content": [{"startIndex": s + 3 + r * (2 * nc + 1) + 2 * c}]} for c in range(nc)]} for r in range(nr)]
            return {"body": {"content": [{"startIndex": 0}, {"startIndex": s, "table": {"tableRows": rows}}]}}
        if "body(content(startIndex))" in url:
            s, nr, nc = st["table"]
            return {"body": {"content": [{"startIndex": s + 3 + nr * (2 * nc + 1)}]}}
        if "defaultFooterId" in url:
            return {}
        if url.endswith("?fields=body"):
            return {"body": {"content": []}}
        raise AssertionError(url)
    return st, request


out.mkdir(parents=True, exist_ok=True)
D.mermaid_png = fake_mermaid
D.carry = lambda paths: ([f"https://carry/{i}" for i in range(len(paths))], "carrier")
D.delete = lambda fid: None
gapi.stamp = lambda *a: None
for md in sorted(samples.glob("*.md")):
    for k, v in DEFAULTS.items():  # load_theme は値を書き換えるので、doc.md ごとに既定に戻す
        setattr(D, k, v)
    D.STYLES.clear()
    D.STYLES.update(STYLES)
    err = io.StringIO()
    with contextlib.redirect_stderr(err):
        d = D.from_md(md.name)
    canon = D.canon_doc(d)
    st, D.request = fake_api()
    with contextlib.redirect_stdout(io.StringIO()):
        D.build("doc1", d, force=True)
    o = {"meta": d.meta, "blocks": d.blocks, "warnings": d.warnings, "canon": canon, "batches": st["batches"]}
    (out / f"{md.stem}.json").write_text(json.dumps(o, ensure_ascii=False, indent=1).replace(str(work / "build") + "/", "") + "\n")
    print(md.stem, len(d.blocks), "blocks", sum(map(len, st["batches"])), "requests")
shutil.rmtree(work)
