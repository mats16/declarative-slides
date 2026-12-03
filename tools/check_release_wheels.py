#!/usr/bin/env python3
"""公開したリリースの wheel を、PyPI・TestPyPI に出す前に確かめる（docs/release.md）。

usage: python3 tools/check_release_wheels.py <フォルダ> <タグ> <GitHub の prerelease の印 true|false>
  フォルダには、リリースから取った *.whl と SHA256SUMS を置く。
  wheel がちょうど 3 つで、名前・WHEEL のタグ・METADATA の名前と版が、タグを PEP 440 に書き換えた版と合うこと、
  SHA256SUMS に wheel ごとの行があって値が合うこと、prerelease の印と版が合うことを確かめ、PEP 440 の版を出す。
"""
import hashlib, sys, zipfile
from email.parser import Parser
from pathlib import Path

from build_wheel import TAGS, pep440


def check(folder: Path, tag: str, prerelease: str) -> str:
    if not tag.startswith("v"): sys.exit(f"タグ {tag} が v で始まらない")
    v = pep440(tag[1:])
    # 印を見て TestPyPI か PyPI かを選ぶので、版と食い違ったら出さない
    if prerelease not in ("true", "false") or (prerelease == "true") != ("-" in tag):
        sys.exit(f"GitHub の prerelease の印（{prerelease}）が版 {v} と合わない")
    want = {f"d2slides-{v}-py3-none-{t}.whl": t for t in TAGS.values()}
    got = sorted(p.name for p in folder.glob("*.whl"))
    if got != sorted(want): sys.exit(f"wheel は {', '.join(sorted(want))} のはずが、{', '.join(got) or 'ない'}")
    lines = (line.split(maxsplit=1) for line in (folder / "SHA256SUMS").read_text().splitlines() if line.strip())
    sums = {name: digest for digest, name in lines}
    info = f"d2slides-{v}.dist-info"
    for name, t in want.items():
        if sums.get(name) != hashlib.sha256((folder / name).read_bytes()).hexdigest():
            sys.exit(f"{name} の SHA-256 が SHA256SUMS と合わない（行がないか、値が違う）")
        with zipfile.ZipFile(folder / name) as z:
            meta = Parser().parsestr(z.read(f"{info}/METADATA").decode())
            wheel = Parser().parsestr(z.read(f"{info}/WHEEL").decode())
        if (meta["Name"], meta["Version"]) != ("d2slides", v): sys.exit(f"{name} の METADATA は {meta['Name']} {meta['Version']}")
        if wheel.get_all("Tag") != [f"py3-none-{t}"]: sys.exit(f"{name} の WHEEL のタグは {wheel.get_all('Tag')}")
    return v


if __name__ == "__main__":
    if len(sys.argv) != 4: sys.exit(__doc__)
    print(check(Path(sys.argv[1]), sys.argv[2], sys.argv[3]))
