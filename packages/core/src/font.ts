// 書体のファイル（TrueType・OpenType）から、字の送り幅と ascent・descent を読む。DOM も node のモジュールも使わないので、ブラウザでも動く。
import { OdError } from "./errors.ts";

/** 字幅の表。widths は字（コードポイント 1 つ）→ 送り幅（upem の単位）。JSON にできるので、index.html に使う字だけを埋め込める */
export type Metrics = { family: string; weight: number; upem: number; ascent: number; descent: number; lineGap: number; widths: Record<string, number> };

export type Sfnt = { view: DataView; tables: Map<string, { offset: number; length: number }> };

export function sfnt(data: Uint8Array | ArrayBuffer): Sfnt {
  const u = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(u.buffer, u.byteOffset, u.byteLength);
  const tag = (o: number) => String.fromCharCode(u[o]!, u[o + 1]!, u[o + 2]!, u[o + 3]!);
  const magic = view.byteLength >= 12 ? view.getUint32(0) : 0;
  if (magic !== 0x00010000 && tag(0) !== "OTTO" && tag(0) !== "true") throw new OdError("TrueType・OpenType の書体のファイルでない（WOFF・WOFF2 はほどいてから渡す）");
  const tables = new Map<string, { offset: number; length: number }>();
  for (let i = 0, n = view.getUint16(4); i < n; i++) {
    const o = 12 + i * 16;
    tables.set(tag(o), { offset: view.getUint32(o + 8), length: view.getUint32(o + 12) });
  }
  for (const t of ["head", "hhea", "hmtx", "cmap", "maxp"]) if (!tables.has(t)) throw new OdError(`書体のファイルに ${t} の表がない`);
  return { view, tables };
}

/** コードポイント → 字形の番号（cmap の Unicode の表。format 12 があればそれ、なければ format 4） */
export function cmap({ view: v, tables }: Sfnt): Map<number, number> {
  const base = tables.get("cmap")!.offset, out = new Map<number, number>();
  const subs: { pid: number; eid: number; off: number; fmt: number }[] = [];
  for (let i = 0, n = v.getUint16(base + 2); i < n; i++) {
    const o = base + 4 + i * 8, off = base + v.getUint32(o + 4);
    subs.push({ pid: v.getUint16(o), eid: v.getUint16(o + 2), off, fmt: v.getUint16(off) });
  }
  const uni = (s: (typeof subs)[number]) => s.pid === 0 || (s.pid === 3 && (s.eid === 1 || s.eid === 10));
  const sub = subs.find((s) => uni(s) && s.fmt === 12) ?? subs.find((s) => uni(s) && s.fmt === 4);
  if (!sub) throw new OdError("書体のファイルに Unicode の cmap（format 4・12）がない");
  const o = sub.off;
  if (sub.fmt === 12) {
    for (let i = 0, n = v.getUint32(o + 12); i < n; i++) {
      const g = o + 16 + i * 12, lo = v.getUint32(g), hi = v.getUint32(g + 4), gid = v.getUint32(g + 8);
      for (let c = lo; c <= hi; c++) out.set(c, gid + c - lo);
    }
    return out;
  }
  const seg = v.getUint16(o + 6) / 2, ends = o + 14, starts = ends + seg * 2 + 2, deltas = starts + seg * 2, ranges = deltas + seg * 2;
  for (let i = 0; i < seg; i++) {
    const end = v.getUint16(ends + i * 2), start = v.getUint16(starts + i * 2), delta = v.getInt16(deltas + i * 2), ro = ranges + i * 2, r = v.getUint16(ro);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      const g = r === 0 ? c : v.getUint16(ro + r + (c - start) * 2);
      const gid = g === 0 && r !== 0 ? 0 : (g + delta) & 0xffff;
      if (gid) out.set(c, gid);
    }
  }
  return out;
}

/** 字幅の表を読む。family・weight は呼ぶ側の名前（書体の中の名前は見ない） */
export function readFont(data: Uint8Array | ArrayBuffer, family: string, weight: number): Metrics {
  const f = sfnt(data), v = f.view, t = (k: string) => f.tables.get(k)!.offset;
  const upem = v.getUint16(t("head") + 18), hhea = t("hhea");
  const nh = v.getUint16(hhea + 34), hmtx = t("hmtx");
  const adv = (g: number) => v.getUint16(hmtx + Math.min(g, nh - 1) * 4);
  const widths: Record<string, number> = {};
  for (const [c, g] of cmap(f)) widths[String.fromCodePoint(c)] = adv(g);
  return { family, weight, upem, ascent: v.getInt16(hhea + 4), descent: -v.getInt16(hhea + 6), lineGap: v.getInt16(hhea + 8), widths };
}

/** 使う字だけの字幅の表（index.html に埋め込む） */
export function pickWidths(m: Metrics, text: Iterable<string>): Metrics {
  const widths: Record<string, number> = {};
  for (const c of text) if (c in m.widths) widths[c] = m.widths[c]!;
  return { ...m, widths };
}
