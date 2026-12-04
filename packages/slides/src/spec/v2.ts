// slides/v2: 色を使い方の名前で書く。中（Deck・テーマの枠）は Python 版から写した v1 の名前のままなので、読むときに直す。
import { OdError } from "@od/core/errors";
import { COLOR_NAMES, V2, V2_NAMES } from "../consts.ts";
import { copyFloats } from "./py.ts";


export { V2, V2_NAMES };
const TO_V1: Record<string, string> = Object.fromEntries(V2_NAMES.map((k) => [k, V2[k]![0]]));
const TO_V2: Record<string, string> = Object.fromEntries(V2_NAMES.filter((k) => k !== "ON_INVERSE").map((k) => [V2[k]![0], k]));

/** 色を書くキー（文字列の値だけ）。fills は [行, 列, 色] の並び。raw の中は Deck の引数なので、v1 のまま読む。 */
export const COLOR_KEYS = new Set(["fill", "borderColor", "color", "backgroundColor", "borderLeftColor", "borderTopColor", "markFill", "markColor"]);

type Obj = Record<string, unknown>;

function walk(o: unknown, f: (c: string, key: string, loc: string) => string, loc: string): unknown {
  if (Array.isArray(o)) return copyFloats(o, o.map((v, i) => walk(v, f, `${loc}[${i}]`))); // 2.0 と書いた数の印も写す
  if (!o || typeof o !== "object") return o;
  // fromEntries は __proto__ のキーも自身のキーとして残す（代入だとプロトタイプになり、知らないキーとして止められない）
  const out: Obj = Object.fromEntries(Object.entries(o as Obj).map(([k, v]) => {
    const at = `${loc}.${k}`;
    if (k === "raw") return [k, v];
    if (COLOR_KEYS.has(k) && typeof v === "string") return [k, f(v, k, at)];
    if (k === "fills" && Array.isArray(v)) return [k, v.map((x, i) => (Array.isArray(x) && typeof x[2] === "string" ? [x[0], x[1], f(x[2], "fills", `${at}[${i}][2]`)] : x))];
    return [k, walk(v, f, at)];
  }));
  return copyFloats(o as object, out);
}

/** 本文の色を、中で使う v1 の名前に直す。知らない名前と古い名前は、場所を付けて止める。 */
export function fromV2<T>(body: T, where: string): T {
  return walk(body, (c, _k, loc) => {
    if (c in TO_V1) return TO_V1[c]!;
    const hint = c in TO_V2 ? `（古い名前。${TO_V2[c]} と書く）` : c === "WHITE" ? "（古い名前。文字なら ON_INVERSE、地なら CARD と書く）" : "";
    throw new OdError(`${where}${loc}: 色 ${JSON.stringify(c)} は書けない${hint}（${V2_NAMES.join("・")}。6 桁は書けない）`);
  }, "") as T;
}

/** v1 の色の名前 c を v2 の名前にする（raw を形のキーに昇格するとき）。WHITE は、文字（color）なら ON_INVERSE、地なら CARD。 */
export const colorToV2 = (c: string, key: string): string => (c === "WHITE" ? (key === "color" ? "ON_INVERSE" : "CARD") : TO_V2[c] ?? c);

/** テーマのファイルの colors のキーを、中で使う v1 の名前に直す。 */
export function themeColorsFromV2(colors: Record<string, string>, where: string): Record<string, string> {
  return Object.fromEntries(Object.entries(colors).map(([k, v]) => {
    if (!(k in TO_V1) || k === "ON_INVERSE") throw new OdError(`${where}: colors の ${k} は書けない（${V2_NAMES.filter((n) => n !== "ON_INVERSE").join("・")}）`);
    return [TO_V1[k]!, v];
  }));
}

export const themeColorsToV2 = (colors: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(colors).map(([k, v]) => [TO_V2[k] ?? k, v]));

/** schema の色の enum とテーマの colors のキーを、v2 の名前にする。 */
export function schemaV2<T>(o: T): T {
  const v1 = JSON.stringify([...COLOR_NAMES]);
  const go = (x: unknown): unknown => {
    if (Array.isArray(x)) return JSON.stringify(x) === v1 ? [...V2_NAMES] : x.map(go);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x as Obj).map(([k, v]) => [k, k === "colors" ? colorsSchema(v) : go(v)]));
    return x;
  };
  return go(o) as T;
}

/** テーマのファイルの colors の schema のキーを、v2 の名前にする。 */
function colorsSchema(v: unknown): unknown {
  const o = v as { properties?: Obj } & Obj;
  if (!o || typeof o !== "object" || !o.properties) return v;
  return { ...o, properties: Object.fromEntries(Object.entries(o.properties).map(([k, d]) => [TO_V2[k] ?? k, d])) };
}

/** 早見表（spec_brief）の色の行を、v2 の名前と使い方にする。 */
export const briefV2 = (brief: string): string =>
  brief.replace(/^色: .*$/m, "色（使い方の名前。値はテーマが決める。文字の色は塗りと地から決まる）:\n" + V2_NAMES.map((n) => `  ${n}: ${V2[n]![1]}`).join("\n"));
