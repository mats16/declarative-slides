// 組むときに読むファイル（ページの JSON、手元の画像、テーマ、テンプレート、asset）。
// 呼ぶ側が中身を渡せば（useFiles）、ホストのファイルより先にそれを読む。ブラウザーでは渡したものしか読まない（host-browser.ts）。
import { readFileSync, resolve, statSync } from "#host";
import { OdError } from "@od/core/errors";

let files = new Map<string, string | Uint8Array>();

export class FileInputError extends OdError {
  readonly file: string;
  readonly where: string;
  constructor(message: string, file: string, where = file) {
    super(message);
    this.file = file;
    this.where = where;
  }
}

/** パス → 中身。相対のパスはカレントディレクトリ（ブラウザーでは /）から解く。compile の中で組み始めに置き、組み終わったら空にする */
export function useFiles(f: Record<string, string | Uint8Array> = {}): void {
  files = new Map(Object.entries(f).map(([k, v]) => [resolve(k), v]));
}

export function readText(p: string): string {
  const v = files.get(resolve(p));
  if (v === undefined) return readFileSync(p, "utf8");
  return typeof v === "string" ? v : new TextDecoder().decode(v);
}

export function readJson(p: string): any {
  return inputFile(p, () => JSON.parse(readText(p)));
}

/** 読み込みだけでなく、そのファイルの検証で止まっても発生元を保つ。 */
export function inputFile<T>(file: string, read: () => T): T {
  try {
    return read();
  } catch (e) {
    if (e instanceof FileInputError) throw e;
    throw new FileInputError(e instanceof OdError ? e.message : `${file}: 読めない（${e instanceof Error ? e.message : String(e)}）`, file);
  }
}

export function readBytes(p: string): Uint8Array {
  const v = files.get(resolve(p));
  if (v === undefined) return readFileSync(p);
  return typeof v === "string" ? new TextEncoder().encode(v) : v;
}

export function isFile(p: string): boolean {
  if (files.has(resolve(p))) return true;
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}
