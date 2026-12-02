import { expect, test } from "bun:test";
import { normalizePresentation } from "./live_compare.ts";

function presentation(run: string) {
  const id = (name: string) => `${run}_${name}`;
  return {
    presentationId: id("deck"), revisionId: id("revision"), title: id("title"),
    slides: [{ objectId: id("slide"), pageElements: [
      { objectId: id("shape"), title: "図形の説明", description: "代替テキスト", shape: {
        placeholder: { parentObjectId: id("placeholder") },
        text: { textElements: [
          { textRun: { content: "See kix.summary r123_ SLIDES_API123_456", style: { link: { pageObjectId: id("slide") } } } },
          { paragraphMarker: { bullet: { listId: id("list") } } },
        ], lists: { [id("list")]: { nestingLevel: { 0: { glyph: "●" } } } } },
      } },
      { objectId: id("image"), image: { contentUrl: id("content"), sourceUrl: id("source") } },
      { objectId: id("line"), line: { startConnection: { connectedObjectId: id("shape") } } },
    ], slideProperties: {
      layoutObjectId: id("layout"), masterObjectId: id("master"),
      notesPage: { objectId: id("notes"), notesProperties: { speakerNotesObjectId: id("speaker"), notesMasterId: id("notesMaster") },
        pageElements: [{ objectId: id("speaker"), shape: { text: { textElements: [{ textRun: { content: "See kix.summary" } }] } } }] },
    } }],
    layouts: [{ objectId: id("layout"), pageElements: [{ objectId: id("placeholder") }] }],
    masters: [{ objectId: id("master") }], notesMaster: { objectId: id("notesMaster"), pageElements: [] },
  };
}

test("ID とその参照・リストのキー・画像の一時 URL だけが違うデッキは同じ", () => {
  const a = presentation("r123"), b = presentation("SLIDES_API456_789");
  expect(normalizePresentation(a)).toEqual(normalizePresentation(b));
  expect(a.slides[0]!.objectId).toBe("r123_slide");
});

test("要素のタイトル・説明・本文・ノート・外部リンクの差を残す", () => {
  const a = presentation("r123");
  const changes: ((p: any) => void)[] = [
    (p) => { p.slides[0].pageElements[0].title = "別の説明"; },
    (p) => { p.slides[0].pageElements[0].description = "別の代替テキスト"; },
    (p) => { p.slides[0].pageElements[0].shape.text.textElements[0].textRun.content = "See kix.appendix r456_ SLIDES_API789_012"; },
    (p) => { p.slides[0].slideProperties.notesPage.pageElements[0].shape.text.textElements[0].textRun.content = "See kix.appendix"; },
    (p) => { p.slides[0].pageElements[0].shape.text.textElements[0].textRun.style.link = { url: "https://example.com/kix.summary" }; },
    (p) => { p.notesMaster.pageElements = [{ objectId: "extra", title: "ノートマスターの中身" }]; },
  ];
  for (const change of changes) {
    const b = structuredClone(a);
    change(b);
    expect(normalizePresentation(a)).not.toEqual(normalizePresentation(b));
  }
  const b: any = structuredClone(a), c: any = structuredClone(a);
  b.slides[0].pageElements[0].shape.text.textElements[0].textRun.style.link = { url: "https://example.com/kix.summary" };
  c.slides[0].pageElements[0].shape.text.textElements[0].textRun.style.link = { url: "https://example.com/kix.appendix" };
  expect(normalizePresentation(b)).not.toEqual(normalizePresentation(c));
});

test("ID の文字列をそろえてもリンクや接続の対象の違いを残す", () => {
  const a = presentation("r123"), b = presentation("r456");
  b.slides[0]!.pageElements[2]!.line!.startConnection.connectedObjectId = "r456_image";
  expect(normalizePresentation(a)).not.toEqual(normalizePresentation(b));
  const c = presentation("r456");
  c.slides[0]!.pageElements[0]!.shape!.text.textElements[0]!.textRun!.style.link.pageObjectId = "missing_slide";
  expect(normalizePresentation(a)).not.toEqual(normalizePresentation(c));
});
