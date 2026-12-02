// Python の json.dumps の既定の出力（", " と ": "、ensure_ascii=True、float は repr）。build がページの中身のハッシュを取る文字列（pages_of）と、送る要求の本文。
// JS の数は 2.0 と 2 を分けられないので、Python で必ず float になる値（RgbColor の成分と箇条書きの字下げ）だけを、キーで見分けて "1.0" と書く。

/** 必ず float の値: 親のキー → 成分のキー。rgb() の int / 255（"rgbColor" の下と、colorScheme の "color" の下）と、箇条書きの字下げの pt(size * 1.3)・pt(size / 2)。
 * 字下げを int で書くと、14pt の箇条書きのページ（7.0）が Python の build と違うハッシュになり、Python が組んだデッキを TS で組むと作り直していた（2026-12-03、docs/live-check.md）。 */
const FLOAT_KEYS: Record<string, Set<string>> = {
  rgbColor: new Set(["red", "green", "blue"]),
  color: new Set(["red", "green", "blue"]),
  indentStart: new Set(["magnitude"]),
  indentFirstLine: new Set(["magnitude"]),
};

/** Python の repr(float)。桁は JS と同じ最短の表し方で、書き方（指数にする範囲・"e-05"・".0"）だけ Python にそろえる。 */
export function pyFloat(x: number): string {
  if (Number.isNaN(x)) return "NaN";
  if (x === Infinity) return "Infinity";
  if (x === -Infinity) return "-Infinity";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [m, e] = x.toExponential().split("e"); // 最短の桁（toExponential() は桁を省くと最短）
  const neg = m!.startsWith("-");
  const digits = m!.replace("-", "").replace(".", "");
  const exp = Number(e);
  let s: string;
  if (exp >= -4 && exp < 16) {
    if (exp < 0) s = "0." + "0".repeat(-exp - 1) + digits;
    else if (digits.length <= exp + 1) s = digits + "0".repeat(exp + 1 - digits.length) + ".0";
    else s = digits.slice(0, exp + 1) + "." + digits.slice(exp + 1);
  } else {
    s = (digits.length > 1 ? digits[0] + "." + digits.slice(1) : digits) + "e" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
  }
  return neg ? "-" + s : s;
}

/** ensure_ascii=True の文字列（UTF-16 の単位ごとに \uXXXX。Python も astral はサロゲートの対で書く）。 */
export function pyString(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const ch = s[i]!;
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (c < 0x20 || c > 0x7e) out += "\\u" + c.toString(16).padStart(4, "0");
    else out += ch;
  }
  return out + '"';
}

function num(x: number, float: boolean): string {
  if (float || !Number.isInteger(x)) return pyFloat(x);
  return BigInt(x).toString(); // Python の int は指数にしない
}

/** json.dumps(o, sort_keys=sortKeys)。undefined のキーは書かない（JSON.stringify と同じ）。 */
export function pyJsonDumps(o: unknown, sortKeys = false): string {
  const dump = (v: unknown, parent: string | null, key: string | null): string => {
    if (v === null || v === undefined) return "null";
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "number") return num(v, !!(parent && key && FLOAT_KEYS[parent]?.has(key)));
    if (typeof v === "string") return pyString(v);
    if (Array.isArray(v)) return "[" + v.map((x) => dump(x, parent, null)).join(", ") + "]";
    if (typeof v === "object") {
      let ks = Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined);
      if (sortKeys) ks = ks.sort();
      return "{" + ks.map((k) => pyString(k) + ": " + dump((v as Record<string, unknown>)[k], key, k)).join(", ") + "}";
    }
    throw new TypeError(`JSON にできない値: ${typeof v}`);
  };
  return dump(o, null, null);
}
