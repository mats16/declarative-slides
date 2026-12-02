// Python と同じ文字にする小さな部品（repr・浮動小数の str・"{:.2f}"・splitlines・math.dist）。spec の止める文と警告を Python と同じにするため。

// JS の数は 2.0 と 2 を見分けないので、JSON に小数点か指数で書いた整数の値（Python の float）の場所を覚える（json.ts の parseJson が印を付ける）。
// 印のない整数の値は int とみなす（JS で作った dict を渡したとき）。
const FLOATS = new WeakMap<object, Set<string>>();

/** container[key] が、JSON で float として書かれた整数の値か。 */
export function isFloat(container: unknown, key: string | number): boolean {
  return container !== null && typeof container === "object" && (FLOATS.get(container)?.has(String(key)) ?? false);
}

export function markFloat(container: object, key: string | number): void {
  if (!FLOATS.has(container)) FLOATS.set(container, new Set());
  FLOATS.get(container)!.add(String(key));
}

/** 同じキーを持つ写しに、float の印を写す。 */
export function copyFloats<T extends object>(from: object, to: T): T {
  const f = FLOATS.get(from);
  if (f) for (const k of f) if (k in to) markFloat(to, k);
  return to;
}

/** Python の \s（str の正規表現）の字。 */
export const PY_SPACE = "\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";

/** Python の repr(float)。整数の値でも "2.0" にする（Python で float と分かっている値に使う）。 */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [m, ex] = x.toExponential().split("e") as [string, string];
  const neg = m.startsWith("-");
  const digits = m.replace("-", "").replace(".", "");
  const n = Number(ex);
  let s: string;
  if (n >= -4 && n < 16) {
    if (n < 0) s = "0." + "0".repeat(-n - 1) + digits;
    else if (digits.length <= n + 1) s = digits + "0".repeat(n + 1 - digits.length) + ".0";
    else s = digits.slice(0, n + 1) + "." + digits.slice(n + 1);
  } else {
    s = digits[0]! + (digits.length > 1 ? "." + digits.slice(1) : "") + "e" + (n < 0 ? "-" : "+") + String(Math.abs(n)).padStart(2, "0");
  }
  return (neg ? "-" : "") + s;
}

/** Python の str(数)。整数の値は int とみなす。 */
export function numStr(x: number): string {
  if (Number.isInteger(x)) return Math.abs(x) < 1e21 ? String(x) : BigInt(x).toString();
  return floatRepr(x);
}

const NONPRINT = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;

/** Python の repr(str)。 */
export function strRepr(s: string): string {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const c of s) {
    const cp = c.codePointAt(0)!;
    if (c === "\\") out += "\\\\";
    else if (c === q) out += "\\" + q;
    else if (c === "\t") out += "\\t";
    else if (c === "\n") out += "\\n";
    else if (c === "\r") out += "\\r";
    else if (c !== " " && NONPRINT.test(c))
      out += cp < 0x100 ? "\\x" + cp.toString(16).padStart(2, "0") : cp < 0x10000 ? "\\u" + cp.toString(16).padStart(4, "0") : "\\U" + cp.toString(16).padStart(8, "0");
    else out += c;
  }
  return out + q;
}

/** Python の repr（JSON から読んだ値）。f は v そのものが float か。中の数は入れ物の float の印を見る。 */
export function pyRepr(v: unknown, f = false): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return f || !Number.isInteger(v) ? floatRepr(v) : numStr(v);
  if (typeof v === "string") return strRepr(v);
  if (Array.isArray(v)) return "[" + v.map((x, i) => pyRepr(x, isFloat(v, i))).join(", ") + "]";
  if (typeof v === "object") return "{" + Object.entries(v).map(([k, x]) => `${strRepr(k)}: ${pyRepr(x, isFloat(v, k))}`).join(", ") + "}";
  return String(v);
}

/** Python の str(container[key])（数は float の印を見る）。 */
export const numAt = (container: any, key: string | number): string => pyRepr(container[key], isFloat(container, key));

/** Python の str（f 文字列の {v}）。文字列はそのまま、ほかは repr。 */
export const pyStr = (v: unknown): string => (typeof v === "string" ? v : pyRepr(v));

/** Python の f"{x:.{n}f}"。2 進の値を正確な 10 進にして、偶数への丸めで丸める。 */
export function fixed(x: number, n = 2): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  const [m, e] = decompose(Math.abs(x));
  let num = m, den = 1n;
  if (e >= 0) num <<= BigInt(e);
  else den <<= BigInt(-e);
  num *= 10n ** BigInt(n);
  let q = num / den;
  const r2 = (num % den) * 2n;
  if (r2 > den || (r2 === den && q % 2n === 1n)) q += 1n;
  const s = q.toString().padStart(n + 1, "0");
  return (neg ? "-" : "") + (n ? s.slice(0, -n) + "." + s.slice(-n) : s);
}

function decompose(x: number): [bigint, number] {
  const buf = new DataView(new ArrayBuffer(8));
  buf.setFloat64(0, x);
  const hi = buf.getUint32(0), lo = buf.getUint32(4);
  const exp = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  if (exp === 0) return [mant, -1074];
  mant |= 1n << 52n;
  return [mant, exp - 1075];
}

/** Python の str.splitlines()。 */
export function splitlines(s: string): string[] {
  if (!s) return [];
  const out = s.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (out[out.length - 1] === "") out.pop();
  return out;
}

/** Python の int(s)・float(s) の数字（\d は Unicode の 10 進の数字）を ASCII にする。 */
export function asciiDigits(s: string): string {
  return s.replace(/\p{Nd}/gu, (c) => {
    let cp = c.codePointAt(0)!, k = 0;
    while (/\p{Nd}/u.test(String.fromCodePoint(cp - 1))) cp--, k++;
    return String(k % 10);
  });
}

// ---- math.dist・math.hypot（CPython 3.11 の vector_norm。誤差の少ない和で、Math.hypot と値が違うことがある） ----
function dlSplit(x: number): [number, number] {
  const t = x * 134217729.0;
  const hi = t - (t - x);
  return [hi, x - hi];
}

function dlMul(x: number, y: number): [number, number] {
  const [xh, xl] = dlSplit(x), [yh, yl] = dlSplit(y);
  const p = xh * yh, q = xh * yl + xl * yh;
  const z = p + q;
  return [z, p - z + q + xl * yl];
}

function vectorNorm(vec: number[]): number {
  let max = 0, nan = false;
  for (const v of vec) {
    if (Number.isNaN(v)) nan = true;
    else if (v > max) max = v;
  }
  if (max === Infinity) return max;
  if (nan) return NaN;
  if (max === 0 || vec.length <= 1) return max;
  const maxE = Math.floor(Math.log2(max)) + 1; // frexp の指数（max は正規化数）
  let scale = 2 ** -maxE;
  if (max * scale >= 1) scale /= 2; // log2 の丸めの誤差
  else if (max * scale < 0.5) scale *= 2;
  let csum = 1.0, frac1 = 0.0, frac2 = 0.0;
  for (let x of vec) {
    x *= scale;
    const [hi, lo] = dlMul(x, x);
    const s = csum + hi;
    frac2 += csum - s + hi;
    csum = s;
    frac1 += lo;
  }
  let h = Math.sqrt(csum - 1.0 + (frac1 + frac2));
  const [hi, lo] = dlMul(-h, h);
  const s = csum + hi;
  frac2 += csum - s + hi;
  csum = s;
  frac1 += lo;
  const x = csum - 1.0 + (frac1 + frac2);
  h += x / (2.0 * h);
  return h / scale;
}

/** Python の math.dist(p, q)。 */
export const dist = (p: readonly number[], q: readonly number[]): number => vectorNorm(p.map((v, i) => Math.abs(v - q[i]!)));

/** Python の math.hypot(*xs)。 */
export const hypot = (...xs: number[]): number => vectorNorm(xs.map(Math.abs));
