// slides/v2（色を使い方の名前で書く）: 書き換えても組む要求が期待値（fixtures/slides）と同じか、書けない名前を止めるか。
import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { state } from "@od/core/text";
import { COLOR_NAMES } from "../src/consts.ts";
import { loadDeck } from "../src/engine.ts";
import { specSchema } from "../src/spec/schema.ts";
import { fromV2, schemaV2, toV2, V2_NAMES, type Unresolved } from "../src/spec/v2.ts";
import { readTheme } from "../src/theme.ts";
import { upgradeDeckV2, upgradeThemeV2, upgradeRaw } from "../src/upgrade.ts";

const root = join(import.meta.dir, "../../..");
const opts = { copyright: "© Example", company: "Example", run: "r0", assetsDirs: [join(root, "fixtures/assets")] };
const copy = () => {
  const d = mkdtempSync(join(tmpdir(), "od-v2-"));
  cpSync(join(root, "fixtures/samples"), d, { recursive: true });
  return d;
};

test("帯の raw 引数は v1・v2 とも upgrade で書き換えず、要求を保つ", async () => {
  const d = mkdtempSync(join(tmpdir(), "od-edge-upgrade-")), file = join(d, "page.json");
  for (const apiVersion of ["slides/v1", "slides/v2"]) for (const edge of ["left", "top"]) {
    const raw = { edge, edge_color: "RED" };
    const page = { apiVersion, kind: "page", title: "帯", body: [
      { type: "card", text: "本文", raw },
      { type: "card", num: 1, text: "印つき", raw },
    ] };
    const source = JSON.stringify(page);
    writeFileSync(file, source);
    const before = await loadDeck(file, opts);
    expect(await upgradeRaw([file], opts, () => {})).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(source);
    expect((await loadDeck(file, opts)).requests).toEqual(before.requests);
  }
});

test("従来の共通色の raw 引数は v1・v2 とも昇格できる", async () => {
  const d = mkdtempSync(join(tmpdir(), "od-shared-upgrade-")), file = join(d, "page.json");
  for (const apiVersion of ["slides/v1", "slides/v2"]) {
    writeFileSync(file, JSON.stringify({ apiVersion, kind: "page", title: "既存の色", body: [
      { type: "card", text: "本文", raw: { fill: "PANEL", line: "RULE" } },
    ] }));
    const before = await loadDeck(file, opts);
    expect(await upgradeRaw([file], opts, () => {})).toBe(2);
    expect(JSON.parse(readFileSync(file, "utf8")).body[0]).toEqual({ type: "card", text: "本文", fill: "PANEL", line: "RULE" });
    expect((await loadDeck(file, opts)).requests).toEqual(before.requests);
  }
});

test("カードの帯の色は v1・v2 を往復でき、組む要求も同じ", async () => {
  for (const [v1Color, v2Color] of [["RED", "ACCENT"], ["NAVY", "INVERSE"]]) {
    const body = [{ type: "card", text: "帯の見本", edge: "left", edge_color: v1Color }];
    const unresolved: Unresolved[] = [];
    const v2 = toV2(body, true, unresolved);
    expect(v2[0]!.edge_color).toBe(v2Color);
    expect(unresolved).toEqual([]);
    expect(fromV2(v2, "page")).toEqual(body);
    const page = { kind: "page", title: "帯" };
    const before = await loadDeck({ ...page, apiVersion: "slides/v1", body }, opts);
    const after = await loadDeck({ ...page, apiVersion: "slides/v2", body: v2 }, opts);
    expect(after.requests).toEqual(before.requests);
  }
});

for (const theme of ["navy", "white", "blue"])
  test(`v2 に書き換えても組む要求は同じ（${theme}）`, async () => {
    const d = copy();
    state.phrases.clear();
    const r = await upgradeDeckV2(join(d, "deck.json"), { ...opts, theme });
    expect(r.kept).toEqual([]);
    expect(r.written.length).toBe(readdirSync(d).filter((f) => f.endsWith(".json") && f !== "theme.json" && f !== "component.json").length);
    for (const f of r.written) {
      const o = JSON.parse(readFileSync(f, "utf8"));
      expect(o.apiVersion).toBe("slides/v2");
      const v1only = COLOR_NAMES.filter((n) => !V2_NAMES.includes(n));
      expect(JSON.stringify(o).match(new RegExp(`"(fill|line|color|bg)": "(${v1only.join("|")})"`))).toBeNull();
    }
    const l = await loadDeck(join(d, "deck.json"), { ...opts, theme });
    expect(l.requests).toEqual(JSON.parse(readFileSync(join(root, "fixtures/slides", theme, "requests.json"), "utf8")));
  });

test("テーマの CARD が白でなければ、地の WHITE は直さずに v1 のまま残す", async () => {
  const d = copy();
  const dark = JSON.parse(readFileSync(join(root, "packages/slides/themes/navy.json"), "utf8"));
  dark.colors.CARD = "0A0A0A";
  writeFileSync(join(d, "darkcard.json"), JSON.stringify(dark));
  writeFileSync(join(d, "w.json"), JSON.stringify({ apiVersion: "slides/v1", kind: "page", title: "白", body: [{ type: "box", fill: "WHITE", h: 1 }, { type: "text", text: "a", color: "WHITE", fill: "NAVY" }] }));
  writeFileSync(join(d, "deck.json"), JSON.stringify({ apiVersion: "slides/v1", kind: "deck", name: "x", theme: "darkcard", pages: ["w.json", "cards.json"] }));
  const r = await upgradeDeckV2(join(d, "deck.json"), { ...opts, themeFiles: [join(d, "darkcard.json")] });
  expect(r.kept.map((k) => [k.file.split("/").pop(), k.unresolved.map((u) => u.loc)])).toEqual([["w.json", [".body[0].fill"]]]);
  expect(JSON.parse(readFileSync(join(d, "w.json"), "utf8")).apiVersion).toBe("slides/v1");
  expect(r.written.map((f) => f.split("/").pop()).sort()).toEqual(["cards.json", "deck.json"]);
});

test("v2 のファイルに v1 の名前や知らない名前を書くと止める", async () => {
  const d = copy();
  writeFileSync(join(d, "deck.json"), JSON.stringify({ apiVersion: "slides/v2", kind: "deck", name: "x", pages: ["p.json"] }));
  for (const [c, hint] of [["NAVY", "slides/v2 では INVERSE"], ["WHITE", "文字なら ON_INVERSE"], ["PINK", "INVERSE"]]) {
    writeFileSync(join(d, "p.json"), JSON.stringify({ apiVersion: "slides/v2", kind: "page", title: "t", body: [{ type: "box", fill: c, h: 1 }] }));
    await expect(loadDeck(join(d, "deck.json"), opts)).rejects.toThrow(hint);
  }
});

test("テーマのファイルを v2 にしても、読んだテーマは同じ", () => {
  for (const name of ["navy", "white", "blue"]) {
    const d = mkdtempSync(join(tmpdir(), "od-v2t-"));
    const f = join(d, `${name}.json`);
    cpSync(join(root, "packages/slides/themes", `${name}.json`), f);
    const before = readTheme(f);
    expect(upgradeThemeV2(f)).toBe(true);
    const o = JSON.parse(readFileSync(f, "utf8"));
    expect(Object.keys(o.colors).every((k) => V2_NAMES.includes(k))).toBe(true);
    expect(readTheme(f)).toEqual(before);
  }
});

test("v2 の schema は色を使い方の名前で並べる", () => {
  const s = JSON.stringify(schemaV2(specSchema()));
  expect(s).toContain('"INVERSE"');
  expect(s).not.toContain('"NAVY"');
  expect(s).toContain("slides/v2");
});

test("v2 でもテーマの pageLayouts・footer とページの pageLayout・areas・background を読み、背景の overlay の色を使い方の名前で書ける", async () => {
  const d = mkdtempSync(join(tmpdir(), "od-v2-"));
  writeFileSync(join(d, "lay.json"), JSON.stringify({ apiVersion: "slides/v2", kind: "theme", footer: { pageNumber: { x: 11.5 } }, pageLayouts: { photo: { extends: "page", areas: { a: { x: 0, y: 0, w: 6, h: 6 } } } } }));
  const img = join(root, "fixtures/assets/gcp/bigquery.png");
  const page = (v: string, color: string) => ({ apiVersion: v, kind: "page", type: "page", title: "見出し", pageLayout: "photo", areas: { a: [{ type: "image", src: img }] },
    background: { image: img, overlay: { color, opacity: 0.5 } } });
  const o = { ...opts, theme: "lay", themeFiles: [join(d, "lay.json")] };
  const v2 = await loadDeck(page("slides/v2", "INVERSE"), o), v1 = await loadDeck(page("slides/v1", "NAVY"), o);
  expect(v2.requests).toEqual(v1.requests);
  expect(readTheme(join(d, "lay.json")).footer).toEqual({ pageNumber: { x: 11.5 } });
});
