// 部品の shape（角丸・四角・ピル・card の帯）。Python にない記述なので、要求とエラーを直接確かめる。
import { expect, test } from "bun:test";
import { CARD_EDGE_W, EMU } from "../src/consts.ts";
import { loadDeck } from "../src/engine.ts";

const page = (el: Record<string, unknown>) => loadDeck([{ apiVersion: "slides/v2", kind: "page", type: "page", title: "t", body: [el] }], { copyright: "c", run: "r0" });
const load = (card: Record<string, unknown>) => page({ type: "card", head: "h", text: "b", ...card });
/** 図形の [x, y, w, h]（in）と塗り。 */
const shapes = async (card: Record<string, unknown>, el = false) => {
  const rs = (await (el ? page(card) : load(card))).requests as any[];
  return rs.filter((r) => r.createShape).map(({ createShape: { objectId, shapeType, elementProperties: { size, transform } } }) => ({
    kind: shapeType as string,
    box: [transform.translateX, transform.translateY, size.width.magnitude, size.height.magnitude].map((v: number) => Math.round((v / EMU) * 1000) / 1000),
    fill: rs.find((r) => r.updateShapeProperties?.objectId === objectId)?.updateShapeProperties.shapeProperties.shapeBackgroundFill?.solidFill?.color,
  }));
};

test("左の帯は、四角のカードの左端に、カードと同じ高さで重なる", async () => {
  const [card, bar] = (await shapes({ border_left_color: "INVERSE" })).filter((s) => s.kind === "RECTANGLE" && s.fill);
  expect(card!.box[2]).toBeGreaterThan(1);
  expect(bar!.box).toEqual([card!.box[0]!, card!.box[1]!, CARD_EDGE_W, card!.box[3]!]);
  expect(bar!.fill).toEqual({ themeColor: "DARK1" }); // v2 の INVERSE は NAVY
});

test("上の帯はカードの幅いっぱい", async () => {
  const s = await shapes({ border_top_color: "ACCENT" });
  const bar = s.find((v) => v.box[3] === CARD_EDGE_W)!, card = s[s.indexOf(bar) - 1]!;
  expect(card.kind).toBe("RECTANGLE");
  expect(bar.box).toEqual([card.box[0]!, card.box[1]!, card.box[2]!, CARD_EDGE_W]);
  expect(bar.fill).toEqual((await shapes({ fill: "ACCENT" })).find((v) => v.fill && v.box[2] > 1)!.fill);
});

test("薄いカードの帯はカードの高さ・幅を超えない", async () => {
  for (const edge of ["top", "left"]) {
    const s = (await shapes({ [`border_${edge}_color`]: "ACCENT", h: edge === "top" ? 0.03 : 1, w: edge === "left" ? 0.03 : 2, head: "", text: "" }))
      .filter((v) => v.kind === "RECTANGLE" && v.fill);
    const [card, bar] = s;
    expect(bar!.box).toEqual(card!.box);
  }
});

test("帯は左か上の 1 つだけ。カードに描けない形は止める", async () => {
  await expect(load({ border_left_color: "ACCENT", border_top_color: "ACCENT" })).rejects.toThrow("帯は border_left_color か border_top_color のどちらか 1 つ");
  await expect(load({ shape: "chevron" })).rejects.toThrow("shape");
});

test("帯は四角のカードにだけ描き、角丸・ピルのカードでは描かずに警告する", async () => {
  const sq = await shapes({ shape: "rectangle", border_left_color: "ACCENT" });
  expect(sq.filter((s) => s.kind === "RECTANGLE" && s.fill).length).toBe(2);
  for (const shape of ["round_rectangle", "pill"]) {
    const d = await load({ shape, border_left_color: "ACCENT" });
    expect(d.requests).toEqual((await load({ shape })).requests);
    expect(d.deck.warnings.join()).toContain(`shape: ${shape} のカードには描かない`);
  }
});

test("0.1.x の corner・edge・edge_color・radius は、書き換え先を示して止める", async () => {
  await expect(load({ corner: "square" })).rejects.toThrow("corner: shape に変わった（round → round_rectangle、square → rectangle、pill → pill）");
  await expect(load({ edge: "left" })).rejects.toThrow("edge: border_left_color か border_top_color に変わった");
  await expect(load({ edge_color: "ACCENT" })).rejects.toThrow("edge_color: border_left_color か border_top_color に変わった");
  await expect(page({ type: "label", text: "札", radius: 0.2 })).rejects.toThrow("radius: 書けなくなった");
  await expect(page({ type: "box", h: 1, fill: "PANEL", radius: 0.2 })).rejects.toThrow("radius: 書けなくなった");
});

test("四角のカードは四角 1 つ、既定と round_rectangle は角丸（部品の組み合わせ）", async () => {
  const sq = (await shapes({ shape: "rectangle" })).filter((s) => s.fill);
  expect(sq.map((s) => s.kind)).toEqual(["RECTANGLE"]);
  const round = (await shapes({})).map((s) => s.kind);
  expect(round).toContain("ELLIPSE");
  expect((await shapes({ shape: "round_rectangle" })).map((s) => s.kind)).toEqual(round);
});

test("label・text の pill は短い辺の半分の丸み、label の rectangle は四角", async () => {
  // 角丸は隅の円と十字の四角で組む。pill は左右の円が上下で重なり、円の直径は短い辺と同じ
  const pill = (await shapes({ type: "label", text: "札", w: 2, h: 0.5, shape: "pill" }, true)).filter((s) => s.kind === "ELLIPSE");
  expect(pill.map((s) => s.box[3])).toEqual([0.5, 0.5]);
  const text = (await shapes({ type: "text", text: "文", fill: "PANEL", h: 0.6, shape: "pill" }, true)).filter((s) => s.kind === "ELLIPSE");
  expect(text[0]!.box[3]).toBe(0.6);
  const sq = (await shapes({ type: "label", text: "札", w: 2, shape: "rectangle" }, true)).filter((s) => s.fill);
  expect(sq.map((s) => s.kind)).toEqual(["RECTANGLE"]);
});

test("番号の形は num_shape。num のあるカードの shape: round_rectangle は書き換えを促す", async () => {
  const dot = async (card: Record<string, unknown>) => (await shapes(card)).filter((s) => s.kind === "ELLIPSE" && s.box[2] === s.box[3] && s.box[2] > 0.3).length;
  expect(await dot({ num: 1 })).toBe(1); // 番号の正円
  expect(await dot({ num: 1, num_shape: "round_rectangle" })).toBe(0);
  expect((await load({ num: 1, shape: "round_rectangle" })).deck.warnings.join()).toContain("番号の形なら num_shape に書く");
  await expect(load({ num_shape: "ellipse" })).rejects.toThrow("num_shape: 番号（num）の形なので、num を書いたカードで使う");
  await expect(load({ num: 1, shape: "ellipse" })).rejects.toThrow("番号の形は num_shape: ellipse に書く");
});

test("背の高い text・label のピルは丸みと文字領域の重なりを警告する", async () => {
  for (const el of [
    { type: "text", fill: "PANEL", valign: "top" },
    { type: "text", line: "RULE", valign: "bottom" },
    { type: "label" },
    { type: "label", align: "left" },
  ]) {
    const d = await page({ ...el, text: "Status", w: 3, h: 2, shape: "pill" });
    expect(d.deck.warnings.join()).toContain("ピルの丸みが文字領域にかかる見込み");
  }
  for (const el of [
    { type: "label", text: "札", w: 2, h: 0.4 },
    { type: "text", text: "文", fill: "PANEL", w: 3, h: 2, pad: 1 },
    { type: "text", text: "", fill: "PANEL", w: 3, h: 2 },
  ]) {
    expect((await page({ ...el, shape: "pill" })).deck.warnings.join()).not.toContain("ピルの丸みが文字領域にかかる見込み");
  }
  const row = await page({ type: "row", items: [
    { type: "label", text: "札", shape: "pill" },
    { type: "text", text: "文", h: 2 },
  ] });
  expect(row.deck.warnings.join()).toContain("ピルの丸みが文字領域にかかる見込み");
});

test("ピルの診断は描画と同じ文字サイズの既定余白を使う", async () => {
  for (const type of ["text", "label"]) {
    const el = { type, text: "Status", size: 18, fill: "PANEL", align: "left", w: 3, h: 0.8, shape: "pill" };
    const implicit = await page(el), explicit = await page({ ...el, pad: 0.25 });
    expect(implicit.requests).toEqual(explicit.requests);
    expect(implicit.deck.warnings).toEqual(explicit.deck.warnings);
    expect(implicit.deck.warnings.join()).not.toContain("ピルの丸みが文字領域にかかる見込み");
    const small = { ...el, text: "{9:Status}" };
    const a = await page(small), b = await page({ ...small, pad: 9 / 72 });
    expect(a.requests).toEqual(b.requests);
    expect(a.deck.warnings).toEqual(b.deck.warnings);
    expect(a.deck.warnings.join()).toContain("ピルの丸みが文字領域にかかる見込み");
  }
});
