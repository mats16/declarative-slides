// 使う字だけの書体（index.html に埋め込む WOFF2）。字形の番号は変えず、使わない字形の中身だけを空にする（GSUB・GPOS・hmtx は書き換えずに使える）。
import { brotliCompressSync, constants } from "node:zlib";
import { cmap, sfnt, type Sfnt } from "./font.ts";

const pad4 = (n: number) => (n + 3) & ~3;

/** 字 text から GSUB の置き換え（縦書き・異体字・合字の先）と、複合の字形の部品までたどった字形の番号 */
function closure(f: Sfnt, text: Iterable<string>): Set<number> {
  const map = cmap(f), keep = new Set<number>([0]);
  for (const c of text) {
    const g = map.get(c.codePointAt(0)!);
    if (g !== undefined) keep.add(g);
  }
  const v = f.view, gsub = f.tables.get("GSUB");
  if (gsub) {
    const u16 = (o: number) => v.getUint16(o);
    const coverage = (o: number): number[] => {
      const out: number[] = [];
      if (u16(o) === 1) for (let i = 0; i < u16(o + 2); i++) out.push(u16(o + 4 + i * 2));
      else for (let i = 0; i < u16(o + 2); i++) for (let g = u16(o + 4 + i * 6); g <= u16(o + 6 + i * 6); g++) out.push(g);
      return out;
    };
    const subs: [number, number, number[]][] = []; // [種類, 表の位置, 置き換える字形]。文脈の置き換え（5・6）はほかの lookup を呼ぶだけなので見ない
    const list = gsub.offset + u16(gsub.offset + 8);
    for (let i = 0; i < u16(list); i++) {
      const lk = list + u16(list + 2 + i * 2);
      for (let j = 0; j < u16(lk + 4); j++) {
        let t = u16(lk), st = lk + u16(lk + 6 + j * 2);
        if (t === 7) [t, st] = [u16(st + 2), st + v.getUint32(st + 4)];
        if ([1, 2, 3, 4, 8].includes(t)) subs.push([t, st, coverage(st + u16(st + 2))]);
      }
    }
    // 置き換えの先がさらに置き換わるので、増えなくなるまで回す。どの言語・機能で使うかは見ない（多めに残す）
    for (let n = -1; n !== keep.size;) {
      n = keep.size;
      for (const [t, st, cov] of subs) {
        cov.forEach((g, k) => {
          if (!keep.has(g)) return;
          if (t === 1) keep.add(u16(st) === 1 ? (g + v.getInt16(st + 4)) & 0xffff : u16(st + 6 + k * 2));
          else if (t === 2 || t === 3) {
            const seq = st + u16(st + 6 + k * 2);
            for (let i = 0; i < u16(seq); i++) keep.add(u16(seq + 2 + i * 2));
          } else if (t === 4) {
            const set = st + u16(st + 6 + k * 2);
            for (let i = 0; i < u16(set); i++) {
              const lig = set + u16(set + 2 + i * 2), parts = Array.from({ length: u16(lig + 2) - 1 }, (_, m) => u16(lig + 4 + m * 2));
              if (parts.every((p) => keep.has(p))) keep.add(u16(lig));
            }
          } else if (t === 8) {
            const back = u16(st + 4), ahead = st + 6 + back * 2, subst = ahead + 2 + u16(ahead) * 2;
            keep.add(u16(subst + 2 + k * 2));
          }
        });
      }
    }
  }
  // 複合の字形の部品
  const head = f.tables.get("head")!.offset, loca = f.tables.get("loca")!.offset, glyf = f.tables.get("glyf")!.offset;
  const long = v.getInt16(head + 50) === 1;
  const at = (g: number) => (long ? v.getUint32(loca + g * 4) : v.getUint16(loca + g * 2) * 2);
  const todo = [...keep];
  while (todo.length) {
    const g = todo.pop()!, a = at(g);
    if (at(g + 1) === a || v.getInt16(glyf + a) >= 0) continue;
    for (let o = glyf + a + 10, flags = 0x20; flags & 0x20;) {
      flags = v.getUint16(o);
      const part = v.getUint16(o + 2);
      if (!keep.has(part)) { keep.add(part); todo.push(part); }
      o += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    }
  }
  return keep;
}

type Table = { tag: string; data: Uint8Array };

/** 使う字（text）だけの字形を残した表の並び。CFF の書体（OTTO）は glyf を持たないので null */
export function subsetTables(data: Uint8Array, text: Iterable<string>): Table[] | null {
  const f = sfnt(data);
  if (!f.tables.has("glyf") || !f.tables.has("loca")) return null;
  const v = f.view, keep = closure(f, text);
  const head = f.tables.get("head")!, loca = f.tables.get("loca")!.offset, glyf = f.tables.get("glyf")!.offset;
  const long = v.getInt16(head.offset + 50) === 1, n = v.getUint16(f.tables.get("maxp")!.offset + 4);
  const at = (g: number) => (long ? v.getUint32(loca + g * 4) : v.getUint16(loca + g * 2) * 2);
  let size = 0;
  for (const g of keep) if (g < n) size += pad4(at(g + 1) - at(g));
  const ng = new Uint8Array(size), nl = new DataView(new ArrayBuffer((n + 1) * 4));
  let o = 0;
  for (let g = 0; g < n; g++) {
    nl.setUint32(g * 4, o);
    if (!keep.has(g)) continue;
    ng.set(new Uint8Array(v.buffer, v.byteOffset + glyf + at(g), at(g + 1) - at(g)), o);
    o += pad4(at(g + 1) - at(g));
  }
  nl.setUint32(n * 4, o);
  const out: Table[] = [];
  for (const [tag, t] of f.tables) {
    if (tag === "DSIG") continue; // 中身を変えたので署名は合わない
    let d = new Uint8Array(v.buffer, v.byteOffset + t.offset, t.length);
    if (tag === "glyf") d = ng;
    else if (tag === "loca") d = new Uint8Array(nl.buffer);
    else if (tag === "head") {
      d = d.slice();
      new DataView(d.buffer).setInt16(50, 1); // loca を 4 バイトの位置で書いた
    }
    out.push({ tag, data: d });
  }
  return out.sort((a, b) => (a.tag < b.tag ? -1 : 1));
}

/** 書体のファイルの表を、中身を変えずに並べる（字形を絞れない書体を WOFF2 にする） */
export function sfntTables(data: Uint8Array): Table[] {
  const f = sfnt(data);
  return [...f.tables].map(([tag, t]) => ({ tag, data: new Uint8Array(f.view.buffer, f.view.byteOffset + t.offset, t.length) })).sort((a, b) => (a.tag < b.tag ? -1 : 1));
}

/** 表の並びを TrueType の書体のファイルにする（resvg で、埋め込む前後の描画を比べる） */
export function toSfnt(tables: Table[]): Uint8Array {
  const n = tables.length, dir = 12 + n * 16;
  const out = new Uint8Array(dir + tables.reduce((a, t) => a + pad4(t.data.length), 0)), v = new DataView(out.buffer);
  const es = Math.floor(Math.log2(n));
  v.setUint32(0, 0x00010000);
  v.setUint16(4, n);
  v.setUint16(6, 2 ** es * 16);
  v.setUint16(8, es);
  v.setUint16(10, n * 16 - 2 ** es * 16);
  let o = dir;
  tables.forEach((t, i) => {
    const e = 12 + i * 16;
    for (let k = 0; k < 4; k++) out[e + k] = t.tag.charCodeAt(k);
    out.set(t.data, o);
    let sum = 0;
    for (let k = 0; k < pad4(t.data.length); k += 4) sum = (sum + v.getUint32(o + k)) >>> 0;
    v.setUint32(e + 4, sum);
    v.setUint32(e + 8, o);
    v.setUint32(e + 12, t.data.length);
    o += pad4(t.data.length);
  });
  return out;
}

const base128 = (n: number): number[] => {
  const out = [n & 0x7f];
  for (n >>>= 7; n; n >>>= 7) out.unshift(0x80 | (n & 0x7f));
  return out;
};

/** 表の並びを WOFF2 にする。表は変換せず（glyf・loca も null の変換）、まとめて Brotli で縮める */
export function toWoff2(tables: Table[]): Uint8Array {
  // glyf のすぐ後に loca を置く（WOFF2 の決まり）
  const ts = tables.filter((t) => t.tag !== "loca");
  const loca = tables.find((t) => t.tag === "loca");
  if (loca) ts.splice(ts.findIndex((t) => t.tag === "glyf") + 1, 0, loca);
  const dir: number[] = [];
  for (const t of ts) {
    dir.push(t.tag === "glyf" || t.tag === "loca" ? 0xff : 0x3f, ...[...t.tag].map((c) => c.charCodeAt(0)), ...base128(t.data.length));
  }
  const raw = new Uint8Array(ts.reduce((a, t) => a + t.data.length, 0));
  let o = 0;
  for (const t of ts) { raw.set(t.data, o); o += t.data.length; }
  const z = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  const len = pad4(48 + dir.length + z.length), out = new Uint8Array(len), v = new DataView(out.buffer);
  v.setUint32(0, 0x774f4632); // wOF2
  v.setUint32(4, ts.some((t) => t.tag === "CFF ") ? 0x4f54544f : 0x00010000); // OTTO か TrueType
  v.setUint32(8, len);
  v.setUint16(12, ts.length);
  v.setUint32(16, 12 + 16 * ts.length + ts.reduce((a, t) => a + pad4(t.data.length), 0));
  v.setUint32(20, z.length);
  out.set(dir, 48);
  out.set(z, 48 + dir.length);
  return out;
}
