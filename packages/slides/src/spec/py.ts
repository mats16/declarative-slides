// spec の文と計算の小さな部品（値の書き方・"{:.2f}" の丸め・splitlines・誤差の少ない math.dist）。

/** Python の \s（str の正規表現）の字。 */
export const PY_SPACE = "\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";

/** 止める文と警告に書く値（JSON の書き方）。 */
export const show = (v: unknown): string => (typeof v === "number" && !Number.isFinite(v) ? String(v) : JSON.stringify(v) ?? "null"); // NaN・Infinity は API から渡せる

/** 文字列はそのまま、ほかは show。 */
export const showText = (v: unknown): string => (typeof v === "string" ? v : show(v));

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
