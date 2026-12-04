// slides/v2: 色を使い方の名前で書く（計画の「色の名前」）。中では v1 の名前に直して解くので、組む要求は v1 と同じになる。
import { OdError } from "@od/core/errors";
import { COLOR_NAMES } from "../consts.ts";
import { copyFloats } from "./py.ts";

export const API_V2 = "slides/v2";

/** v2 の名前 → [v1 の名前, 何に使うか]。encoder が入れる Google の枠は v1 のまま（consts.ts の ROLE）。 */
export const V2: Record<string, [string, string]> = {
  TEXT: ["TEXT", "本文の文字"],
  BACKGROUND: ["BG", "本文のページの地"],
  INVERSE: ["NAVY", "濃い地（表紙と扉の地、結論のバンド、表の見出しの行、コードの箱）"],
  PANEL: ["PANEL", "パネル、表の 1 行おきの地"],
  ACCENT: ["RED", "アクセント（塗り、番号、太い線、18pt 以上の文字）"],
  ACCENT_TEXT: ["RED_TEXT", "18pt 未満の赤の文字（キッカー、強調）"],
  INVERSE_BLOCK: ["NAVY_BLOCK", "扉の中のブロック"],
  MUTED: ["SUB", "補助の文字とフッター"],
  STAGE_GA: ["GA", "GA の札の塗り"],
  STAGE_PREVIEW: ["PREVIEW", "Beta・Private Preview の札の塗り"],
  STAGE_OSS: ["OSS", "OSS の札の塗り"],
  STAGE_PUBLIC_PREVIEW: ["PUBLIC_PREVIEW", "Public Preview の札の塗り"],
  ON_STAGE: ["STAGE_TEXT", "札の文字（OSS の札だけは ON_INVERSE）"],
  INVERSE_ACCENT: ["RED_ON_NAVY", "濃い地の上の強調、扉の小見出しと副題"],
  ACCENT_SOFT: ["RED_SOFT", "淡い赤の地"],
  ON_ACCENT: ["ON_RED", "ACCENT の塗りの上の文字"],
  HEADING: ["HEAD", "本文のページの見出し、カードの見出し、label の文字、表の 1 列目"],
  CARD: ["CARD", "カードと表のセルの地"],
  RULE: ["RULE", "罫線とカードの枠"],
  ON_INVERSE_MUTED: ["SUB_ON_NAVY", "濃い地の上の補足、表紙と扉のフッター"],
  ON_INVERSE: ["WHITE", "濃い地の上の文字"],
  DECORATION: ["DECOR", "章番号（飾り）"],
};
export const V2_NAMES = Object.keys(V2);
const TO_V1: Record<string, string> = Object.fromEntries(V2_NAMES.map((k) => [k, V2[k]![0]]));
const TO_V2: Record<string, string> = Object.fromEntries(V2_NAMES.filter((k) => k !== "ON_INVERSE").map((k) => [V2[k]![0], k]));

/** 色を書くキー（文字列の値だけ）。fills は [行, 列, 色] の並び。raw の中は Deck の引数なので、v1 のまま読む。 */
export const COLOR_KEYS = new Set(["fill", "line", "color", "bg", "border_left_color", "border_top_color"]);

type Obj = Record<string, unknown>;

function walk(o: unknown, f: (c: string, key: string, loc: string) => string, loc: string): unknown {
  if (Array.isArray(o)) return copyFloats(o, o.map((v, i) => walk(v, f, `${loc}[${i}]`))); // 2.0 と書いた数の印も写す
  if (!o || typeof o !== "object") return o;
  const out: Obj = {};
  for (const [k, v] of Object.entries(o as Obj)) {
    const at = `${loc}.${k}`;
    if (k === "raw") out[k] = v;
    else if (COLOR_KEYS.has(k) && typeof v === "string") out[k] = f(v, k, at);
    else if (k === "fills" && Array.isArray(v)) out[k] = v.map((x, i) => (Array.isArray(x) && typeof x[2] === "string" ? [x[0], x[1], f(x[2], "fills", `${at}[${i}][2]`)] : x));
    else out[k] = walk(v, f, at);
  }
  return copyFloats(o as object, out);
}

/** v2 の本文を v1 の名前に直す。知らない名前と v1 の名前は、場所を付けて止める。 */
export function fromV2<T>(body: T, where: string): T {
  return walk(body, (c, _k, loc) => {
    if (c in TO_V1) return TO_V1[c]!;
    const hint = c in TO_V2 ? `（v1 の名前。${API_V2} では ${TO_V2[c]}）` : c === "WHITE" ? `（v1 の名前。${API_V2} では文字なら ON_INVERSE、地なら CARD）` : "";
    throw new OdError(`${where}${loc}: 色 ${JSON.stringify(c)} は書けない${hint}（${V2_NAMES.join("・")}。6 桁は書けない）`);
  }, "") as T;
}

export type Unresolved = { loc: string; key: string; options: Record<string, string> };

/** v1 の本文を v2 の名前に直す。WHITE は、文字（color）なら ON_INVERSE、地なら CARD。地の WHITE は、テーマの CARD が白でなければ直さずに残す。 */
export function toV2<T>(body: T, cardIsWhite: boolean, unresolved: Unresolved[], cardHex = ""): T {
  return walk(body, (c, key, loc) => {
    if (c === "WHITE") {
      if (key === "color") return "ON_INVERSE";
      if (cardIsWhite) return "CARD";
      unresolved.push({ loc, key, options: { CARD: cardHex, ON_INVERSE: "FFFFFF" } });
      return c;
    }
    if (!(COLOR_NAMES as readonly string[]).includes(c)) return c; // 形の外の値（そのまま残し、v2 で読むときに止まる）
    return TO_V2[c] ?? c;
  }, "") as T;
}

/** テーマのファイルの colors のキーを v1 の名前に直す（v2 のテーマのファイル）。 */
export function themeColorsFromV2(colors: Record<string, string>, where: string): Record<string, string> {
  return Object.fromEntries(Object.entries(colors).map(([k, v]) => {
    if (!(k in TO_V1) || k === "ON_INVERSE") throw new OdError(`${where}: colors の ${k} は書けない（${V2_NAMES.filter((n) => n !== "ON_INVERSE").join("・")}）`);
    return [TO_V1[k]!, v];
  }));
}

export const themeColorsToV2 = (colors: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(colors).map(([k, v]) => [TO_V2[k] ?? k, v]));

/** v1 の schema（spec_schema）を v2 にする（色の enum と apiVersion を差し替える）。 */
export function schemaV2(o: unknown): unknown {
  const v1 = JSON.stringify([...COLOR_NAMES]);
  const go = (x: unknown): unknown => {
    if (Array.isArray(x)) return JSON.stringify(x) === v1 ? [...V2_NAMES] : x.map(go);
    if (typeof x === "string") return x.replaceAll("slides/v1", API_V2);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x as Obj).map(([k, v]) => [k, k === "colors" ? colorsSchema(v) : go(v)]));
    return x;
  };
  return go(o);
}

/** テーマのファイルの colors の schema のキーを、v2 の名前にする。 */
function colorsSchema(v: unknown): unknown {
  const o = v as { properties?: Obj } & Obj;
  if (!o || typeof o !== "object" || !o.properties) return v;
  return { ...o, properties: Object.fromEntries(Object.entries(o.properties).map(([k, d]) => [TO_V2[k] ?? k, d])) };
}

/** 早見表（spec_brief）の色の行を、v2 の名前と使い方にする。 */
export const briefV2 = (brief: string): string =>
  brief.replaceAll("slides/v1", API_V2).replace("全部は dslides schema。", "全部は dslides schema --v2。").replace(/^色: .*$/m, "色（使い方の名前。値はテーマが決める。文字の色は塗りと地から決まる）:\n" + V2_NAMES.map((n) => `  ${n}: ${V2[n]![1]}`).join("\n"));
