import { expect, test } from "bun:test";
import { canonJson } from "../src/json.ts";

test("canonJson はキーを並べ、中身が同じなら同じ文字にする", () => {
  expect(canonJson({ b: [1, 2.5, "é\n", null, true], a: { red: 1, blue: 0.5, x: undefined } })).toBe('{"a":{"blue":0.5,"red":1},"b":[1,2.5,"é\\n",null,true]}');
  expect(canonJson({ y: 1, x: [{ q: 7.0, p: 0 }] })).toBe(canonJson({ x: [{ p: 0, q: 7 }], y: 1 }));
  expect(canonJson([undefined])).toBe("[null]");
});
