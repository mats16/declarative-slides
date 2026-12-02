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
