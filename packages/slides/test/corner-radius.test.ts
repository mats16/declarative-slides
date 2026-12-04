// テーマの cornerRadius（角丸の半径）。Python にない記述なので、要求と警告を直接確かめる。
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUILTIN_THEMES } from "../src/assets.ts";
import { EMU } from "../src/consts.ts";
import { loadDeck } from "../src/engine.ts";
import { readTheme, themePages } from "../src/theme.ts";

const dir = mkdtempSync(join(tmpdir(), "od-radius-"));
/** navy に cornerRadius を足したテーマのファイル */
const theme = (radius: unknown): string => {
  const f = join(dir, "rounded.json");
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(join(BUILTIN_THEMES, "navy.json"), "utf8")), cornerRadius: radius }));
  return f;
};
const opts = (radius?: unknown) => ({ copyright: "c", run: "r0", ...(radius === undefined ? {} : { theme: "rounded", themeFiles: [theme(radius)] }) });
const page = (el: Record<string, unknown>, radius?: unknown) => loadDeck([{ apiVersion: "slides/v2", kind: "page", title: "t", body: [el] }], opts(radius));
/** 正円の直径（in）。角丸は隅の円と十字の四角で組むので、円の直径が半径の 2 倍（枠線の内側の塗りは線の太さだけ小さい） */
const circles = async (el: Record<string, unknown>, radius?: unknown) =>
  ((await page(el, radius)).requests as any[]).filter((r) => r.createShape?.shapeType === "ELLIPSE")
    .map((r) => Math.round((r.createShape.elementProperties.size.height.magnitude / EMU) * 1000) / 1000);

test("角丸の半径はテーマの cornerRadius。書かなければ 0.1 in、pill には効かない", async () => {
  const card = { type: "card", head: "h", text: "b" };
  expect(Math.max(...(await circles(card)))).toBe(0.2);
  expect(Math.max(...(await circles(card, 0.2)))).toBe(0.4);
  expect(new Set(await circles({ type: "label", text: "札", w: 2 }, 0.2))).toEqual(new Set([0.4]));
  expect(await circles({ type: "label", text: "札", w: 2, h: 0.5, shape: "pill" }, 0.2)).toEqual([0.5, 0.5]);
});

test("cornerRadius 0 は角丸を四角 1 つで描き、コードの窓も組める", async () => {
  expect(await circles({ type: "card", head: "h", text: "b" }, 0)).toEqual([]);
  const kinds = ((await page({ type: "code", text: "$ ls", title: "zsh" }, 0)).requests as any[]).filter((r) => r.createShape).map((r) => r.createShape.shapeType);
  expect(kinds).not.toContain("ROUND_RECTANGLE");
});

test("cornerRadius は 0 以上の数だけ", async () => {
  await expect(page({ type: "card", head: "h" }, -0.1)).rejects.toThrow("cornerRadius");
  await expect(page({ type: "card", head: "h" }, "0.2")).rejects.toThrow("cornerRadius");
});

test("cornerRadius はデッキの目印に残り、テーマのファイルがなくても同じ要求で組む", async () => {
  const el = [{ apiVersion: "slides/v2", kind: "page", title: "t", body: [{ type: "card", head: "h", text: "b" }] }];
  const o = { copyright: "c", run: "r0", theme: "rounded" };
  const byFile = await loadDeck(el, { ...o, themeFiles: [theme(0.25)] });
  const byDeck = await loadDeck(el, { ...o, deck: themePages("rounded", readTheme(theme(0.25))) });
  expect(byDeck.requests).toEqual(byFile.requests);
});

test("大きな cornerRadius の丸みが文字にかかる見込みを知らせ、既定の 0.1 in では知らせない", async () => {
  const label = { type: "label", text: "長めの札の文字", align: "left", w: 3, h: 1.2 };
  expect((await page(label, 0.6)).deck.warnings.join()).toContain("角丸の丸み（テーマの cornerRadius 0.60 in）が文字領域にかかる見込み");
  expect((await page(label, 0.3)).deck.warnings.join()).not.toContain("角丸の丸み");
  expect((await page(label)).deck.warnings.join()).not.toContain("角丸の丸み");
});

test("カードの大きな角丸も知らせ、四角と帯のカードは除く", async () => {
  const card = { type: "card", w: 3, h: 2, head: "MMMMMMMM", text: "body" };
  for (const shape of [undefined, "round_rectangle"])
    expect((await page({ ...card, ...(shape ? { shape } : {}) }, 1)).deck.warnings.join()).toContain("角丸の丸み");
  for (const extra of [{ shape: "rectangle" }, { border_left_color: "ACCENT" }])
    expect((await page({ ...card, ...extra }, 1)).deck.warnings.join()).not.toContain("角丸の丸み");
  expect((await page(card, 0.2)).deck.warnings.join()).not.toContain("角丸の丸み");
});
