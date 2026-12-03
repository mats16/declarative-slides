import { expect, test } from "bun:test";
import { gposKern, type Sfnt } from "../src/font.ts";

const words = (...ns: number[]): number[] => ns.flatMap((n) => [(n >>> 8) & 255, n & 255]);
const values = (format: number, n: number) => format ? words(n) : [];
const coverage = words(1, 1, 1);

function pair(delta: number, format = 4): number[] {
  const set = [...words(1, 2), ...values(format, delta)];
  return [...words(1, 12 + set.length, format, 0, 1, 12), ...set, ...coverage];
}

function classes(delta: number, format = 4, firstClass = 1): number[] {
  const matrix = [0, 0, 0, 0].flatMap((_, i) => values(format, i === firstClass * 2 ? delta : 0));
  const cov = 16 + matrix.length, c1 = cov + coverage.length, c2 = c1 + 8;
  return [...words(2, cov, format, 0, c1, c2, 2, 2), ...matrix, ...coverage,
    ...words(1, 1, 1, firstClass), ...words(1, 2, 2, 0, 1)];
}

function lookup(subtables: number[][], extension = false): number[] {
  const subs = subtables.map((s) => extension ? [...words(1, 2, 0, 8), ...s] : s);
  let offset = 6 + subs.length * 2;
  const offsets = subs.flatMap((s) => { const at = offset; offset += s.length; return words(at); });
  return [...words(extension ? 9 : 2, 0, subs.length), ...offsets, ...subs.flat()];
}

function font(...lookups: number[][]): Sfnt {
  const feature = [...words(1), ...[..."kern"].map((c) => c.charCodeAt(0)), ...words(8, 0, lookups.length), ...lookups.flatMap((_, i) => words(i))];
  let offset = 2 + lookups.length * 2;
  const offsets = lookups.flatMap((l) => { const at = offset; offset += l.length; return words(at); });
  const gpos = [...words(1, 0, 0, 10, 10 + feature.length), ...feature, ...words(lookups.length), ...offsets, ...lookups.flat()];
  const data = new Uint8Array([...gpos, ...words(1, 0, 4)]);
  return { view: new DataView(data.buffer), tables: new Map([["GPOS", { offset: 0, length: gpos.length }], ["maxp", { offset: gpos.length, length: 6 }]]) };
}

for (const extension of [false, true]) for (const firstClass of [0, 1]) for (const delta of [-80, 0]) {
  test(`class ${firstClass}→0 は後の subtable より先に一致する（値 ${delta}、extension ${extension}）`, () => {
    const got = gposKern(font(lookup([classes(delta, 4, firstClass), pair(-25)], extension)));
    expect(got.get(1)?.get(2) ?? 0).toBe(delta);
    expect(got.get(1)?.get(0) ?? 0).toBe(delta); // ClassDef にない字形も class 0
    expect(got.get(1)?.get(3) ?? 0).toBe(0);
  });
}

for (const first of [pair, classes]) for (const format of [0, 1]) {
  test(`${first.name} の xAdvance のない一致も後の subtable を止める（valueFormat ${format}）`, () => {
    expect(gposKern(font(lookup([first(-80, format), pair(-25)]))).get(1)?.get(2) ?? 0).toBe(0);
  });
}

test("format 1 の先の一致を format 2 で上書きせず、別の lookup は足す", () => {
  const got = gposKern(font(lookup([pair(-25), classes(-80)]), lookup([pair(-10)])));
  expect(got.get(1)?.get(2)).toBe(-35);
  expect(got.get(1)?.get(0)).toBe(-80);
});
