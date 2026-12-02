import { expect, test } from "bun:test";
import { segment } from "../src/budoux.ts";
import fx from "../../../fixtures/python/text.json";

test("BudouX の切れ目は Python の budoux==0.9.3 と同じ", async () => {
  const want = Object.entries(fx.phrases).filter(([, v]) => v !== null) as [string, number[]][];
  const got = await segment(want.map(([t]) => t));
  const bad = want.filter(([t, v]) => JSON.stringify([...got.get(t)!].sort((a, b) => a - b)) !== JSON.stringify(v));
  expect(bad.slice(0, 3)).toEqual([]);
});
