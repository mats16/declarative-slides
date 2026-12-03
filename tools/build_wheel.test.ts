import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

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

function inspect(target: string, commands: Record<string, string>) {
  const d = mkdtempSync(join(tmpdir(), "od-wheel-check-"));
  try {
    const binary = join(d, "od-slides");
    writeFileSync(binary, "not a binary");
    writeFileSync(join(d, "THIRD_PARTY_LICENSES.md"), "");
    const built = run(script, binary, target, "1.0.0", d);
    expect(built.exitCode).toBe(0);
    for (const [name, body] of Object.entries(commands)) {
      writeFileSync(join(d, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    return Bun.spawnSync(["sh", join(import.meta.dir, "check_wheel.sh"), built.stdout.toString().trim()], {
      env: { ...process.env, PATH: `${d}${delimiter}${process.env.PATH}` }, stdout: "pipe", stderr: "pipe",
    });
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

const linuxCommands = {
  readelf: "printf '%s\\n' '0x1 (NEEDED) Shared library: [libc.so.6]'",
  objdump: "printf '%s\\n' '0000 DF *UND* GLIBC_2.17 memcpy'",
};

test("Linux の依存・シンボル検査が失敗したり空だったりしたら、wheel を通さない", () => {
  for (const command of ["readelf", "objdump"] as const) {
    for (const output of [`${linuxCommands[command]}\nexit 17`, "exit 0"]) {
      const result = inspect("linux-x64", { ...linuxCommands, [command]: output });
      expect(result.exitCode).not.toBe(0);
    }
  }
});

const macCommands = {
  otool: `if [ "$1" = "-l" ]; then
  printf '%s\\n' 'cmd LC_BUILD_VERSION' 'minos 13.0'
else
  printf '%s\\n' 'binary:' ' /usr/lib/libSystem.B.dylib (compatibility version 1.0.0)'
fi`,
};

test("macOS の検査は、読めた一部の出力が正しくてもコマンドの失敗で止める", () => {
  for (const flag of ["-l", "-L"]) {
    const result = inspect("darwin-arm64", {
      otool: `${macCommands.otool}\nif [ "$1" = "${flag}" ]; then exit 17; fi`,
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain(`otool ${flag} に失敗した`);
  }
});

test("検査が成功して要求を満たす出力なら、両プラットフォームの wheel を通す", () => {
  for (const [target, commands] of [["linux-x64", linuxCommands], ["darwin-arm64", macCommands]] as const) {
    const result = inspect(target, commands);
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe("");
    expect(result.stdout.toString()).toContain(target === "linux-x64" ? "glibc 2.17" : "minos 13.0");
  }
});
