// v1 のデッキとテーマのファイルを slides/v2（色を使い方の名前で書く）に書き換える。書き換える前と後で組む要求が同じかを確かめ、違えば何も書かない。
import { cpSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { OdError } from "@od/core/errors";
import { loadDeck, type LoadOpts } from "./engine.ts";
import { dumpJson, parseJson } from "./spec/json.ts";
import { API_V2, themeColorsToV2, toV2, type Unresolved } from "./spec/v2.ts";
import { API_VERSION } from "./consts.ts";
import { hexOf, readTheme } from "./theme.ts";
import { specPromoteRaw } from "./spec/schema.ts";
import { specFiles } from "./spec/files.ts";
import { compile } from "./compile.ts";
import { useFiles } from "./read.ts";

/** raw を形のキーに昇格し、組む要求と画像が変わらないときだけ保存する。 */
export async function upgradeRaw(paths: string[], o: LoadOpts, say: (s: string) => void = console.log): Promise<number> {
  const sources: Record<string, string> = {}, next: Record<string, string> = {};
  const counts = new Map<string, number>();
  for (const input of paths) {
    const path = resolve(input);
    let value: unknown;
    try {
      const requested = realpathSync.native(input);
      let normalized: string | undefined;
      try { normalized = realpathSync.native(path); } catch { /* 正規化で別の場所になり、そこにはファイルがないこともある */ }
      if (requested !== normalized)
        throw new OdError(`${input}: パスを正規化すると参照先が変わるので、書き換えなかった。実際のファイル ${requested} を指定する`);
      if (counts.has(path)) continue;
      sources[path] = readFileSync(input, "utf8");
      value = parseJson(sources[path]);
    } catch (e) {
      if (e instanceof OdError) throw e;
      throw new OdError(`${input}: 読めない（${(e as Error).message}）`);
    }
    const n = specPromoteRaw(value);
    counts.set(path, n);
    if (n) next[path] = dumpJson(value) + "\n";
  }
  if (Object.keys(next).length) {
    // 元のパスのまま中身だけ差し替え、相対参照・画像・テーマを同じ条件で解く。
    const beforeFiles = { ...o.files, ...sources }, afterFiles = { ...beforeFiles, ...next };
    const dependencies = await compile(async () => {
      useFiles(beforeFiles);
      return new Map([...counts.keys()].map((path) => {
        const files: string[] = [];
        Array.from(specFiles(path, null, null, false, files));
        return [path, new Set(files.map((f) => resolve(f)))] as const;
      }));
    });
    const roots = [...counts.keys()].filter((path) => ![...dependencies].some(([parent, files]) => parent !== path && files.has(path)));
    for (const path of roots) {
      const before = await loadDeck(path, { ...o, run: "r0", files: beforeFiles });
      const after = await loadDeck(path, { ...o, run: "r0", files: afterFiles });
      if (!isDeepStrictEqual([after.requests, after.deck.images], [before.requests, before.deck.images]))
        throw new OdError(`${path}: raw を形のキーに書き換えると組む要求が変わるので、書き換えなかった`);
    }
    for (const [path, source] of Object.entries(sources)) {
      if (readFileSync(path, "utf8") !== source)
        throw new OdError(`${path}: 確認中に原稿が変わったので、書き換えなかった`);
    }
    for (const [path, source] of Object.entries(next)) writeFileSync(path, source);
  }
  for (const [path, n] of counts) say(`${path}: ${n} 個を形のキーに書き換えた`);
  return [...counts.values()].reduce((a, b) => a + b, 0);
}

export type UpgradeReport = { written: string[]; kept: { file: string; unresolved: Unresolved[] }[]; already: string[] };

/** deck.json と、それが並べるページのファイルを v2 にする。地に書いた WHITE は、テーマの CARD が白のときだけ CARD にし、ほかは直さずにそのファイルを v1 のまま残す。 */
export async function upgradeDeckV2(deckPath: string, o: LoadOpts): Promise<UpgradeReport> {
  const before = await loadDeck(deckPath, { ...o, run: "r0" });
  const cardIsWhite = hexOf("CARD").toUpperCase() === "FFFFFF";
  const files = [...new Set(before.deck.readFiles)];
  const root = resolve(dirname(deckPath));
  // 比較用の写しが外の原稿を読んだり上書きしたりしないよう、書く前にすべての参照を確かめる。
  for (const f of files) {
    const rel = relative(root, f);
    const realRel = relative(realpathSync(root), realpathSync(f));
    const src = parseJson(readFileSync(f, "utf8")) as Record<string, unknown>;
    if (isAbsolute(rel) || rel === ".." || rel.startsWith("../") || rel.startsWith("..\\") || rel !== realRel
      || lstatSync(f).isSymbolicLink()
      || (src.kind === "deck" && Array.isArray(src.pages) && src.pages.some((p) => typeof p === "string" && isAbsolute(p))))
      throw new OdError(`${f}: upgrade はデッキのフォルダ内の相対パスだけ扱う。外のファイルやシンボリックリンクは書き換えない`);
  }
  const report: UpgradeReport = { written: [], kept: [], already: [] };
  const next = new Map<string, string>();
  for (const f of files) {
    const src = parseJson(readFileSync(f, "utf8")) as Record<string, unknown>;
    if (src.apiVersion === API_V2) {
      report.already.push(f);
      continue;
    }
    if (src.apiVersion !== API_VERSION) continue;
    const unresolved: Unresolved[] = [];
    const out = toV2(src, cardIsWhite, unresolved, hexOf("CARD").toUpperCase());
    if (unresolved.length) {
      report.kept.push({ file: f, unresolved });
      continue;
    }
    next.set(f, dumpJson({ ...out, apiVersion: API_V2 }) + "\n");
  }
  if (!next.size) return report;
  // 写したフォルダで v2 のファイルを読み、組む要求が前と同じかを確かめる
  const tmp = mkdtempSync(join(tmpdir(), "od-upgrade-"));
  try {
    cpSync(root, tmp, { recursive: true });
    for (const [f, text] of next) writeFileSync(join(tmp, relative(root, f)), text);
    const after = await loadDeck(join(tmp, relative(root, deckPath)), { ...o, run: "r0" });
    if (!isDeepStrictEqual(after.requests, before.requests))
      throw new OdError(`${deckPath}: v2 に書き換えると組む要求が変わるので、書き換えなかった（色の名前の対応に誤りがある。ファイルの色を確かめる）`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  for (const [f, text] of next) {
    writeFileSync(f, text);
    report.written.push(f);
  }
  return report;
}

/** テーマのファイルを v2 にする（colors のキーを使い方の名前に）。前と後で読んだテーマが同じかを確かめる。 */
export function upgradeThemeV2(path: string): boolean {
  const src = parseJson(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (src.apiVersion === API_V2) return false;
  const before = readTheme(path);
  const out = { ...src, apiVersion: API_V2, ...(src.colors ? { colors: themeColorsToV2(src.colors as Record<string, string>) } : {}) };
  const tmp = mkdtempSync(join(tmpdir(), "od-upgrade-"));
  try {
    const f = join(tmp, path.split(/[\\/]/).pop()!);
    writeFileSync(f, dumpJson(out) + "\n");
    if (!isDeepStrictEqual(readTheme(f), before)) throw new OdError(`${path}: v2 に書き換えると読んだテーマが変わるので、書き換えなかった`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  writeFileSync(path, dumpJson(out) + "\n");
  return true;
}
