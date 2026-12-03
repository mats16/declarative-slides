// テンプレート（Google のデッキ）の masters・layouts と装飾の画像を手元に保存する。手元の描画が、表紙・扉の写真や図形まで Google と同じに描くため。
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OdError } from "@od/core/errors";
import { PAGES_FILE } from "../engine.ts";
import { net, TIMEOUT } from "./net.ts";
import { SLIDES, request } from "./request.ts";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" };

/** テンプレート pid の masters・layouts を dir/pages.json に、画像を dir/img-N.<拡張子> に書く。画像の一時 URL（30 分で切れ、知っていれば誰でも開ける）は残さない */
export async function saveTemplate(pid: string, dir: string): Promise<string> {
  const p = await request("GET", `${SLIDES}/${pid}?fields=presentationId,revisionId,pageSize,masters,layouts`);
  const refs: [Record<string, unknown>, string][] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (k === "contentUrl" && typeof x === "string" ? refs.push([v as Record<string, unknown>, x]) : walk(x));
  };
  walk([p.masters, p.layouts]);
  const files = new Map<string, string>();
  const images: [string, Uint8Array][] = [];
  for (const [node, url] of refs) {
    if (!files.has(url)) {
      const r = await net.fetch(url, { timeout: TIMEOUT });
      const ext = EXT[r.headers.get("content-type")?.split(";")[0]?.trim() ?? ""];
      if (!r.ok || !ext) throw new OdError(`テンプレートの画像を取れなかった（HTTP ${r.status}、${r.headers.get("content-type") ?? "形式が分からない"}）`);
      const name = `img-${files.size + 1}.${ext}`;
      files.set(url, name);
      images.push([name, new Uint8Array(await r.arrayBuffer())]);
    }
    node.contentUrl = files.get(url);
  }
  mkdirSync(dir, { recursive: true });
  rmSync(join(dir, PAGES_FILE), { force: true }); // 画像を書き終えるまで、前の pages.json を使わせない
  for (const [name, data] of images) writeFileSync(join(dir, name), data);
  const file = join(dir, PAGES_FILE);
  writeFileSync(file, JSON.stringify({ presentationId: pid, revisionId: p.revisionId, pageSize: p.pageSize, masters: p.masters ?? [], layouts: p.layouts ?? [] }, null, 1));
  return file;
}
