// card の edge（左か上の色の帯）。Python にない記述なので、要求とエラーを直接確かめる。
import { expect, test } from "bun:test";
import { CARD_EDGE_W, EMU } from "../src/consts.ts";
import { loadDeck } from "../src/engine.ts";

const load = (card: Record<string, unknown>) =>
  loadDeck([{ apiVersion: "slides/v2", kind: "page", type: "page", title: "t", body: [{ type: "card", head: "h", text: "b", ...card }] }], { copyright: "c", run: "r0" });
/** 図形の [x, y, w, h]（in）と塗り。 */
const shapes = async (card: Record<string, unknown>) => {
  const rs = (await load(card)).requests as any[];
  return rs.filter((r) => r.createShape).map(({ createShape: { objectId, shapeType, elementProperties: { size, transform } } }) => ({
    kind: shapeType as string,
    box: [transform.translateX, transform.translateY, size.width.magnitude, size.height.magnitude].map((v: number) => Math.round((v / EMU) * 1000) / 1000),
    fill: rs.find((r) => r.updateShapeProperties?.objectId === objectId)?.updateShapeProperties.shapeProperties.shapeBackgroundFill?.solidFill?.color,
  }));
};

test("左の帯は、四角のカードの左端に、カードと同じ高さで重なる", async () => {
  const [card, bar] = (await shapes({ edge: "left", edge_color: "INVERSE" })).filter((s) => s.kind === "RECTANGLE" && s.fill);
  expect(card!.box[2]).toBeGreaterThan(1);
  expect(bar!.box).toEqual([card!.box[0]!, card!.box[1]!, CARD_EDGE_W, card!.box[3]!]);
  expect(bar!.fill).toEqual({ themeColor: "DARK1" }); // v2 の INVERSE は NAVY
});

test("上の帯はカードの幅いっぱい。帯の色の既定は ACCENT", async () => {
  const s = await shapes({ edge: "top" });
  const bar = s.find((v) => v.box[3] === CARD_EDGE_W)!, card = s[s.indexOf(bar) - 1]!;
  expect(card.kind).toBe("RECTANGLE");
  expect(bar.box).toEqual([card.box[0]!, card.box[1]!, card.box[2]!, CARD_EDGE_W]);
  expect(bar.fill).toEqual((await shapes({ fill: "ACCENT" })).find((v) => v.fill && v.box[2] > 1)!.fill);
});

test("薄いカードの帯はカードの高さ・幅を超えない", async () => {
  for (const edge of ["top", "left"]) {
    const s = (await shapes({ edge, h: edge === "top" ? 0.03 : 1, w: edge === "left" ? 0.03 : 2, head: "", text: "" }))
      .filter((v) => v.kind === "RECTANGLE" && v.fill);
    const [card, bar] = s;
    expect(bar!.box).toEqual(card!.box);
  }
});

test("帯と角丸・ピルは一緒に書けず、edge のない edge_color も止める", async () => {
  await expect(load({ edge: "left", corner: "round" })).rejects.toThrow("帯（edge）のあるカードの角は四角だけ。corner 'round' を外す");
  await expect(load({ edge: "top", corner: "pill" })).rejects.toThrow("corner 'pill' を外す");
  await expect(load({ edge_color: "ACCENT" })).rejects.toThrow("edge_color: 帯の色なので、edge を書いたカードで使う");
  await expect(load({ edge: "right" })).rejects.toThrow("edge");
  expect((await shapes({ edge: "left", corner: "square" })).length).toBeGreaterThan(0);
});
