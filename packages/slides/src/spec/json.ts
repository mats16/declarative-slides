// JSON を Python の json と同じに読み書きする。JS の数は 2.0 と 2 を見分けないので、小数点か指数で書いた整数の値の場所を覚える
// （Python では float。整数の型に通らず、repr は "2.0" になる）。読めない JSON は Python の JSONDecodeError と同じ文で止める。
import { chars } from "@od/core/py";
import { floatRepr, isFloat, markFloat, numStr } from "./py.ts";

export { copyFloats, isFloat, markFloat } from "./py.ts";


export class JsonError extends Error {}

const WS = new Set([" ", "\t", "\n", "\r"]);
const ESC: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
const NUMBER = /^(-?(?:0|[1-9][0-9]*))(\.[0-9]+)?([eE][-+]?[0-9]+)?/;
class Stop {
  at: number;
  constructor(at: number) {
    this.at = at;
  }
}

/** json.loads（Python の C の scanner と同じ受け方と誤りの文）。 */
export function parseJson(text: string): unknown {
  const s = chars(text), n = s.length;
  const fail = (msg: string, pos: number): never => {
    let line = 1, last = -1;
    for (let i = 0; i < pos; i++) if (s[i] === "\n") (line++, (last = i));
    throw new JsonError(`${msg}: line ${line} column ${pos - last} (char ${pos})`);
  };
  const ws = (i: number): number => {
    while (i < n && WS.has(s[i]!)) i++;
    return i;
  };
  const str = (i: number): [string, number] => { // i は始めの " の次
    const begin = i - 1;
    let out = "";
    for (;;) {
      if (i >= n) fail("Unterminated string starting at", begin);
      const c = s[i]!;
      if (c === '"') return [out, i + 1];
      if (c.codePointAt(0)! < 0x20) fail("Invalid control character at", i);
      if (c !== "\\") {
        out += c;
        i++;
        continue;
      }
      const e = s[i + 1];
      if (e === undefined) fail("Unterminated string starting at", begin);
      if (e !== "u") {
        if (!(e! in ESC)) fail("Invalid \\escape", i);
        out += ESC[e!];
        i += 2;
        continue;
      }
      const hex = (at: number): number => {
        const h = s.slice(at, at + 4).join("");
        if (!/^[0-9a-fA-F]{4}$/.test(h)) fail("Invalid \\uXXXX escape", at - 1);
        return parseInt(h, 16);
      };
      let u = hex(i + 2);
      i += 6;
      if (u >= 0xd800 && u <= 0xdbff && s[i] === "\\" && s[i + 1] === "u") {
        const lo = hex(i + 2);
        if (lo >= 0xdc00 && lo <= 0xdfff) {
          u = 0x10000 + ((u - 0xd800) << 10) + (lo - 0xdc00);
          i += 6;
        }
      }
      out += String.fromCodePoint(u);
    }
  };
  const put = (o: Record<string, unknown>, k: string, v: unknown): void => {
    if (k === "__proto__") Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
    else o[k] = v;
  };
  const value = (i: number): [unknown, number, boolean] => { // [値, 次の位置, float か]
    if (i >= n) throw new Stop(i);
    const c = s[i]!;
    if (c === '"') return [...str(i + 1), false];
    if (c === "{") {
      const o: Record<string, unknown> = {};
      i = ws(i + 1);
      if (s[i] === "}") return [o, i + 1, false];
      for (;;) {
        if (s[i] !== '"') fail("Expecting property name enclosed in double quotes", i);
        const [k, j] = str(i + 1);
        i = ws(j);
        if (s[i] !== ":") fail("Expecting ':' delimiter", i);
        const [v, j2, f] = value(ws(i + 1));
        put(o, k, v);
        if (f) markFloat(o, k);
        i = ws(j2);
        if (s[i] === "}") return [o, i + 1, false];
        if (s[i] !== ",") fail("Expecting ',' delimiter", i);
        i = ws(i + 1);
      }
    }
    if (c === "[") {
      const a: unknown[] = [];
      i = ws(i + 1);
      if (s[i] === "]") return [a, i + 1, false];
      for (;;) {
        const [v, j, f] = value(i);
        if (f) markFloat(a, a.length);
        a.push(v);
        i = ws(j);
        if (s[i] === "]") return [a, i + 1, false];
        if (s[i] !== ",") fail("Expecting ',' delimiter", i);
        i = ws(i + 1);
      }
    }
    const word = (w: string): boolean => s.slice(i, i + w.length).join("") === w;
    if (word("null")) return [null, i + 4, false];
    if (word("true")) return [true, i + 4, false];
    if (word("false")) return [false, i + 5, false];
    if (word("NaN")) return [NaN, i + 3, false];
    if (word("Infinity")) return [Infinity, i + 8, false];
    if (word("-Infinity")) return [-Infinity, i + 9, false];
    const m = NUMBER.exec(s.slice(i, i + 400).join(""));
    if (!m) throw new Stop(i);
    if (m[2] || m[3]) return [Number(m[0]), i + m[0].length, true];
    return [Number(m[1]) || 0, i + m[0].length, false]; // -0 の int は 0
  };
  if (s[0] === "﻿") fail("Unexpected UTF-8 BOM (decode using utf-8-sig)", 0);
  let v: unknown, end: number;
  try {
    [v, end] = value(ws(0));
  } catch (x) {
    if (x instanceof Stop) fail("Expecting value", x.at);
    throw x;
  }
  end = ws(end!);
  if (end !== n) fail("Extra data", end);
  return v;
}

/** json.dumps(o, ensure_ascii=False, indent=1)。float の印のある整数は "2.0" と書く。 */
export function dumpJson(o: unknown, indent = 1): string {
  const pad = (k: number): string => " ".repeat(indent * k);
  const num = (v: number, f: boolean): string =>
    Number.isNaN(v) ? "NaN" : v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : f || !Number.isInteger(v) ? floatRepr(v) : numStr(v);
  const dump = (v: unknown, level: number, f: boolean): string => {
    if (v === null || v === undefined) return "null";
    if (typeof v === "boolean") return String(v);
    if (typeof v === "number") return num(v, f);
    if (typeof v === "string") return JSON.stringify(v);
    if (Array.isArray(v))
      return v.length ? "[\n" + v.map((x, i) => pad(level + 1) + dump(x, level + 1, isFloat(v, i))).join(",\n") + "\n" + pad(level) + "]" : "[]";
    const es = Object.entries(v as object);
    return es.length ? "{\n" + es.map(([k, x]) => `${pad(level + 1)}${JSON.stringify(k)}: ${dump(x, level + 1, isFloat(v, k))}`).join(",\n") + "\n" + pad(level) + "}" : "{}";
  };
  return dump(o, 0, false);
}
