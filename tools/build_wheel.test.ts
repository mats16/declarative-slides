import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dir, "build_wheel.py");
const read = `import json, sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
print(json.dumps({i.filename: [i.external_attr >> 16, z.read(i).decode() if "dist-info/" in i.filename and "licenses/" not in i.filename else None] for i in z.infolist()}))`;

function run(...args: string[]) {
  return Bun.spawnSync(["python3", ...args], { stdout: "pipe", stderr: "pipe" });
}

test("バイナリを .data/scripts に実行の権限で置き、RECORD に sha256 と大きさを書く", () => {
  const d = mkdtempSync(join(tmpdir(), "od-wheel-"));
  const binary = join(d, "od-slides-linux-x64"), bytes = "\x7fELF fake";
  writeFileSync(binary, bytes);
  writeFileSync(join(d, "THIRD_PARTY_LICENSES.md"), "# 同梱した依存の許諾\n");
  const r = run(script, binary, "linux-x64", "1.2.3-beta.4", join(d, "out"));
  expect(r.stderr.toString()).toBe("");
  const wheel = r.stdout.toString().trim();
  expect(wheel.endsWith("/od_slides-1.2.3b4-py3-none-manylinux_2_28_x86_64.whl")).toBe(true);
  const files: Record<string, [number, string | null]> = JSON.parse(run("-c", read, wheel).stdout.toString());
  expect(Object.keys(files)).toEqual([
    "od_slides-1.2.3b4.data/scripts/od-slides",
    "od_slides-1.2.3b4.dist-info/licenses/LICENSE",
    "od_slides-1.2.3b4.dist-info/licenses/THIRD_PARTY_LICENSES.md",
    "od_slides-1.2.3b4.dist-info/METADATA",
    "od_slides-1.2.3b4.dist-info/WHEEL",
    "od_slides-1.2.3b4.dist-info/RECORD",
  ]);
  expect(files["od_slides-1.2.3b4.data/scripts/od-slides"]![0]).toBe(0o100755);
  expect(files["od_slides-1.2.3b4.dist-info/WHEEL"]![1]).toContain("Tag: py3-none-manylinux_2_28_x86_64\n");
  expect(files["od_slides-1.2.3b4.dist-info/METADATA"]![1]).toContain("Version: 1.2.3b4\n");
  const digest = createHash("sha256").update(bytes).digest("base64url");
  expect(files["od_slides-1.2.3b4.dist-info/RECORD"]![1]).toContain(`od_slides-1.2.3b4.data/scripts/od-slides,sha256=${digest},${bytes.length}\n`);
});

test("表にない target と、書き換えられない版では止める", () => {
  const d = mkdtempSync(join(tmpdir(), "od-wheel-"));
  const binary = join(d, "od-slides");
  writeFileSync(binary, "");
  writeFileSync(join(d, "THIRD_PARTY_LICENSES.md"), "");
  expect(run(script, binary, "windows-x64", "1.0.0", d).stderr.toString()).toContain("target windows-x64");
  expect(run(script, binary, "linux-x64", "1.0.0-next.1", d).stderr.toString()).toContain("PEP 440");
});
