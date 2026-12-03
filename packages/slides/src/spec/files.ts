// JSON のページのファイルを読んで、ページごとに Deck を呼ぶ（build_slides.py の spec_files・spec_page・spec_where と Deck.spec を写した）。
import { basename, cwd, dirname, isAbsolute, join, relative, resolve } from "#host";
import { OdError } from "@od/core/errors";
import { chars } from "@od/core/py";
import type { Part, Parts } from "@od/core/text";
import { API_VERSION, BAND_BOTTOM, GAP_BODY, KINDS, SUB, W, X, Y_BODY, Y_BODY_NOLEAD, Y_SRC } from "../consts.ts";
import { bandH } from "../measure.ts";
import { specColor, specMd, specPlain } from "./md.ts";
import { SpecPage } from "./page.ts";
import { JsonError, parseJson } from "./json.ts";
import { FileInputError, readText } from "../read.ts";
import { asciiDigits, copyFloats, fixed, PY_SPACE, pyRepr, pyStr } from "./py.ts";
import { API_V2, fromV2 } from "./v2.ts";
import { has, isDict, SPEC_DECK, SPEC_EL, SPEC_PAGE, specCheck, type Obj } from "./schema.ts";

export type SpecSources = Record<string, { json: Obj; component: boolean; file?: string }>;
export class SpecSourceError extends OdError {
  readonly sources: SpecSources;
  constructor(error: OdError, sources: SpecSources) {
    super(error.message);
    this.sources = sources;
  }
}

/** spec_page が Deck に求めるもの。メソッドは Python のキーワード引数を 1 つの dict で受ける（getattr(d, kind)(**kw)）。 */
export interface SpecDeck {
  slides: string[];
  /** JSON のページのファイル名（拡張子なし）→ ページの ID */
  pageNames: Record<string, string>;
  /** 最後に戻った部品の、矢印をつなぐ図形の ID */
  anchor: string | null;
  /** 今の位置（groupSince に渡す） */
  mark(sid: string): number;
  /** mark のあとに作った要素を 1 つのグループにする */
  groupSince(sid: string, m: number): unknown;
  /** 解いた形 */
  resolved: Obj[];
  /** ページの ID → (部品の場所, 文字) */
  specIndex: Record<string, [string, string][]>;
  /** 形の外の書き方（ページ, 場所, キー） */
  specEsc: [string, string, string][];
  /** spec が読んだ JSON のファイル */
  readFiles: string[];
  /** ページの ID → そのページを書いた JSON のファイル */
  pageFiles: Record<string, string>;
  /** ページごとの展開前の JSON。同じ表示名の参照も別の入力として保つ */
  specSources?: Record<string, SpecSources>;
  /** 組んでいる部品の場所（Deck が作った図形の ID に結びつける） */
  at?: string | null;
  warn(msg: string, where?: string | null): void;
  page(kw: { title: string; lead?: string; kicker?: string }): string;
  cover(kw: { title: string; kicker: string; sub?: string; variant?: number }): string;
  divider(kw: { num: string; title: string; sub?: string; variant?: number }): string;
  slide(kw: { bg?: string; foot?: boolean }): string;
  text(sid: string, kw: Obj): unknown;
  label(sid: string, kw: Obj): unknown;
  card(sid: string, kw: Obj): unknown;
  code(sid: string, kw: Obj): unknown;
  table(sid: string, kw: Obj): unknown;
  arrow(sid: string, kw: Obj): unknown;
  image(sid: string, kw: Obj): unknown;
  icon(sid: string, kw: Obj): unknown;
  num(sid: string, kw: Obj): unknown;
  box(sid: string, kw: Obj): unknown;
  band(sid: string, head: string, sub?: string | null): unknown;
  /** 出典の行。足した先頭も含めた parts を返す */
  source(sid: string, parts: Parts): Part[];
  note(sid: string, text: string): void;
}

/** spec_files が出す (ページ, 画像のパスの起点, 場所, 名前) */
export type SpecFile = [Obj, string, string, string | null];

const stem = (p: string): string => {
  const n = basename(p), i = n.lastIndexOf(".");
  return i > 0 && i < n.length - 1 ? n.slice(0, i) : n;
};

/** Python の OSError の文（読めないファイル）。 */
function osError(e: NodeJS.ErrnoException, path: string): string {
  const errno: Record<string, [number, string]> = { ENOENT: [2, "No such file or directory"], EACCES: [13, "Permission denied"], EISDIR: [21, "Is a directory"] };
  const m = e.code ? errno[e.code] : undefined;
  return m ? `[Errno ${m[0]}] ${m[1]}: ${pyRepr(path)}` : e.message;
}

/** src（ファイルのパス、dict、そのどちらかの並び）から (ページ, 画像のパスの起点, 場所, 名前) を順に出す。 */
export function* specFiles(src: unknown, base: string | null = null, where: string | null = null, file = false, read: string[] | null = null, source?: (loc: string, value: SpecSources[string]) => void, sourceFile?: string): Generator<SpecFile> {
  base = base || cwd();
  if (typeof src === "string") {
    const path = isAbsolute(src) ? src : join(base, src);
    const fileIdentity = resolve(path);
    where = where || src;
    let text: string;
    try {
      text = readText(path);
    } catch (e) {
      throw new FileInputError(`${where}: 読めない（${osError(e as NodeJS.ErrnoException, path)}）`, sourceFile ?? fileIdentity, where);
    }
    let o: unknown;
    try {
      o = parseJson(text);
    } catch (e) {
      if (e instanceof JsonError) throw new FileInputError(`${where}: 読めない（${e.message}）`, sourceFile ?? fileIdentity, where);
      throw e;
    }
    if (read !== null) read.push(path);
    yield* specFiles(o, dirname(path), where, true, read, source, fileIdentity);
    return;
  }
  where = where || "spec";
  if (Array.isArray(src) && !file) {
    for (const [i, p] of src.entries()) yield* specFiles(p, base, typeof p === "string" ? null : `${where}[${i}]`, false, read, source);
    return;
  }
  if (!isDict(src)) {
    const message = `${where}: ファイルの先頭は {"apiVersion": "${API_VERSION}", "kind": "deck"・"page"・"component", …}`;
    throw file ? new FileInputError(message, sourceFile ?? where, where) : new OdError(message);
  }
  source?.(where, { json: src, component: src.kind === "component" || (!has(src, "kind") && has(SPEC_EL, src.type)), file: sourceFile });
  let kind: unknown;
  if (file || has(src, "apiVersion") || has(src, "kind")) {
    const v = src.apiVersion ?? null;
    if (v !== API_VERSION && v !== API_V2)
      throw new OdError(`${where}: ` + (v === null ? `apiVersion がない（頭に "apiVersion": "${API_VERSION}" を書く）`
        : `apiVersion ${pyRepr(v)} は読めない（この build_slides.py は ${API_VERSION}。新しい形ならプラグインを update する）`));
    kind = src.kind ?? null;
    if (!(KINDS as readonly unknown[]).includes(kind)) throw new OdError(`${where}: kind ${pyRepr(kind)} はない（${KINDS.join("・")}）`);
  } else kind = has(src, "pages") ? "deck" : has(SPEC_EL, src.type) ? "component" : "page";
  let body: Obj = copyFloats(src, Object.fromEntries(Object.entries(src).filter(([k]) => k !== "apiVersion" && k !== "kind")));
  if (src.apiVersion === API_V2) body = fromV2(body, where); // 色を v1 の名前に直して解く（組む要求は v1 と同じ）
  if (kind === "deck") {
    specCheck(body, SPEC_DECK, `${where}（deck）`);
    for (const p of body.pages as string[]) yield* specFiles(p, base, p, false, read, source);
  } else if (kind === "theme")
    throw new OdError(`${where}: テーマのファイルはページに並べない（deck.json の theme に名前を書く。テーマのファイルだけを見るなら build_slides.py lint <ファイル>）`);
  else if (kind === "component") yield [{ type: "slide", body: [body] }, base, where, null]; // 部品 1 つだけのファイルは、型のないページに置く
  else yield [body, base, where, file ? stem(where) : null];
}

/** 解いた形の部品の並び（els）を d に組む。矢印の link を、部品の場所からつなぎ先の ID に直す。
 * 印のあるカードは、card と、同じ場所に . を付けた続きの部品（.icon・.num・.image・.head・.text）を 1 つのグループにする。 */
export function drawEls(d: SpecDeck, sid: string, els: Obj[]): void {
  const made = new Map<string, unknown>(); // 部品の場所 → つなぎ先の ID
  let card: [string, number] | null = null; // 描いている印のあるカードの場所と、描き始めの位置
  for (const c of els) {
    if (card && !c.loc.startsWith(card[0] + ".")) {
      d.groupSince(sid, card[1]);
      card = null;
    }
    const ckw: Obj = Object.fromEntries(Object.entries(c).filter(([k]) => k !== "call" && k !== "loc"));
    if (ckw.link) {
      const [a, sa, z, sz] = ckw.link;
      ckw.link = [made.get(a), sa, made.get(z), sz];
    }
    if (c.call === "card") card = [c.loc, d.mark(sid)];
    d.at = c.loc;
    d.anchor = null; // 矢印・表・画像はつなぎ先を入れないので、前の部品の値を残さない
    (d[c.call as "text"] as (sid: string, kw: Obj) => unknown).call(d, sid, ckw);
    if (!made.has(c.loc)) made.set(c.loc, d.anchor);
  }
  if (card) d.groupSince(sid, card[1]);
}

/** 1 ページを解いて d に組み、ページの ID を返す。 */
export function specPage(d: SpecDeck, p: unknown, base: string, loc: string, name: string | null = null): string {
  const kind = isDict(p) ? (has(p, "type") ? p.type : "page") : null;
  if (!has(SPEC_PAGE, kind)) throw new OdError(`${loc}: type「${pyStr(kind)}」はない（ページは ${Object.keys(SPEC_PAGE).join("・")}、部品は ${Object.keys(SPEC_EL).join("・")}）`);
  specCheck(p, SPEC_PAGE[kind]!, `${loc}（${kind}）`);
  const kw: Obj = Object.fromEntries(Object.entries(p).filter(([k]) => !["type", "body", "band", "source", "speakerNotes", "authorNotes"].includes(k)).map(([k, v]) => [k, k === "bg" ? specColor(v) : v]));
  d.at = loc;
  const sid = (d[kind as "page"] as (kw: Obj) => string).call(d, kw);
  if (name) {
    if (has(d.pageNames, name)) throw new OdError(`${loc}: ページの名前「${name}」が 2 つある（ファイル名をページの名前にする。同じファイルを 2 回並べない）`);
    d.pageNames[name] = sid;
  }
  const sp = new SpecPage(base, p.bg ?? null);
  sp.index.push(...["title", "lead", "kicker", "sub"].filter((k) => has(p, k)).map((k) => [`${loc}.${k}`, p[k]] as [string, string]));
  const band = p.band ?? null;
  const b: Obj | null = typeof band === "string" ? { text: band } : band;
  const limit = band ? BAND_BOTTOM - bandH(b!.text, b!.sub ?? null) - 0.2 : Y_SRC - 0.08; // 本文の下端の限り
  [sp.body, sp.room] = [`${loc}.body`, limit];
  const bottom = sp.flow(p.body ?? [], X, p.lead ? Y_BODY : Y_BODY_NOLEAD, W, GAP_BODY, `${loc}.body`);
  sp.loneText();
  // U 字は狭いものから引き、広いものがその外を回る（ほかの矢印は書いた順のまま先に）
  const order = sp.arrows.map((a) => [a, Boolean(sp.uEnds(a[0])), sp.uSpan(a[0])] as const);
  order.sort((x, y) => Number(x[1]) - Number(y[1]) || x[2] - y[2]);
  for (const [[e, l, origin, bounds]] of order) sp.link(e, l, origin, bounds);
  sp.marks();
  sp.tangles();
  for (const w of sp.warns) d.warn(w, null); // 場所は警告が持つ。ページの位置で上書きしない
  drawEls(d, sid, sp.out);
  if (band) {
    d.at = `${loc}.band`;
    d.band(sid, b!.text, b!.sub ?? null);
    sp.index.push([`${loc}.band`, b!.text + (b!.sub ?? "")]);
  }
  if (p.body?.length && bottom > limit + 0.01)
    d.warn(`本文が${band ? "結論バンド" : "出典の行"}に重なる見込み（${loc}.body の下端 ${fixed(bottom)} in > ${fixed(limit)} in）。中身を減らすか、ページを分ける`, `${loc}.body`);
  const src = p.source;
  if (src) {
    d.at = `${loc}.source`;
    const parts = d.source(sid, specMd(src, SUB, `${loc}.source`)); // 足した先頭も含める
    sp.index.push([`${loc}.source`, specPlain(parts)]);
  }
  d.at = null;
  if (p.speakerNotes) d.note(sid, p.speakerNotes);
  d.specIndex[sid] = sp.index;
  d.specEsc.push(...sp.esc.map(([l, k]) => [sid, l, k] as [string, string, string]));
  d.resolved.push({ type: kind, loc, ...kw, els: sp.out, ...(band ? { band } : {}), ...(has(p, "source") ? { source: p.source } : {}),
    ...(has(p, "speakerNotes") ? { speakerNotes: p.speakerNotes } : {}) });
  return sid;
}

/** Deck.spec: JSON で書いたページ（ファイルのパス、dict、その並び、deck.json、部品 1 つ）を解いて組み、ページの ID の並びを返す。 */
export function specDeck(d: SpecDeck, src: unknown): string[] {
  const out: string[] = [];
  let sources: SpecSources = {};
  const pageSources = d.specSources ??= {};
  try {
    for (const [p, base, loc, name] of specFiles(src, null, null, false, d.readFiles, (loc, value) => { sources = { [loc]: value }; })) {
      const sid = specPage(d, p, base, loc, name);
      pageSources[sid] = sources;
      out.push(sid);
      const f = join(base, basename(loc));
      if (d.readFiles.length && f === d.readFiles.at(-1)) d.pageFiles[sid] = relative(cwd(), f); // ページを書いたファイル
    }
  } catch (e) {
    if (e instanceof FileInputError) throw e;
    if (e instanceof OdError) throw new SpecSourceError(e, sources);
    throw e;
  }
  return out;
}

const SPACE = new RegExp(`[${PY_SPACE}\\v⏎]`, "gu");
const SPACE_BR = new RegExp(`[${PY_SPACE}\\v]|<br>`, "gu");

/** lint の指摘（「p3: …「文」…」）が引いている文から、JSON の部品の場所を引く。 */
export function specWhere(deck: { slides: string[]; specIndex: Record<string, [string, string][]> }): (hit: string) => string {
  return (hit) => {
    const n = /^p(\p{Nd}+)/u.exec(hit), q = /「([^\n]+?)」/u.exec(hit);
    if (!n || !q || Number(asciiDigits(n[1]!)) > deck.slides.length) return "";
    const t = chars(q[1]!.split(" / ")[0]!.replace(SPACE, "").replace(/^…+|…+$/g, "")).slice(0, 12).join("");
    const k = Number(asciiDigits(n[1]!)) - 1;
    const sid = deck.slides.at(k)!; // p0 は Python の [-1]（最後のページ）
    const locs = (deck.specIndex[sid] ?? []).filter(([, s]) => t && s.replace(SPACE_BR, "").includes(t)).map(([loc]) => loc);
    return locs.length ? `（${[...new Set(locs)].join("・")}）` : "";
  };
}
