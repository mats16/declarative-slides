// fixtures/python/<theme>/resolved.json を、spec_page と同じ呼び出しで Deck に流し、Python の要求・マスター・presentations.get の形と比べる。
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { state as text } from "@od/core/text";
import { SUB } from "../src/consts.ts";
import { specColor, specMd } from "../src/spec/md.ts";
import { Deck } from "../src/deck.ts";
import { localJson } from "../src/local.ts";
import { deckContext, resolved, useBrand, type Dict } from "../src/theme.ts";

const NAME = "JSON のページの見本｜Internal Only"; // samples/json/deck.json の name（tools/export_python.py が組んだデッキ）

/** spec_page が解いた形のページ e を組むのと同じ呼び出し。 */
function replay(d: Deck, e: Dict): void {
  const { type, loc, els, band, source, speakerNotes, ...kw } = e;
  if ("bg" in kw) kw.bg = specColor(kw.bg);
  const sid: string = (d as any)[type](kw);
  d.pageNames[loc.replace(/^.*\//, "").replace(/\.[^.]*$/, "")] = sid;
  const made: Record<string, string> = {};
  for (const { call, loc: l, ...ckw } of els as Dict[]) {
    if (ckw.link) {
      const [a, sa, z, sz] = ckw.link;
      ckw.link = [made[a], sa, made[z], sz];
    }
    const r = (d as any)[call](sid, ckw);
    if (!(l in made)) made[l] = call === "card" || call === "code" ? d.anchor : r;
  }
  if (band) {
    const b = typeof band === "string" ? { text: band } : band;
    d.band(sid, b.text, b.sub ?? null);
  }
  if (source) d.source(sid, specMd(source, SUB, `${loc}.source`));
  if (speakerNotes) d.note(sid, speakerNotes);
}

for (const theme of ["navy", "white", "blue"])
  test(`deck ${theme}`, () => {
    const read = (f: string) => JSON.parse(readFileSync(new URL(`../../../fixtures/python/${theme}/${f}`, import.meta.url), "utf8"));
    text.phrases = new Map(Object.entries(read("phrases.json") as Record<string, number[] | null>).map(([k, v]) => [k, v === null ? null : new Set(v)]));
    useBrand("© Example", "Example");
    const [, , p] = deckContext(theme);
    expect(p).toEqual(read("masters.json"));
    const d = new Deck(NAME, { run: "r0" });
    for (const e of read("resolved.json")) replay(d, e);
    d.finish();
    const meta = read("meta.json");
    const images = d.images.map((i) => i.replace(process.cwd() + "/", "")); // 見本のパスは <ai-desktools>/… で、Deck.image が今いるフォルダからの絶対パスにする
    expect({ slides: d.slides, images, notes: d.notes, warnings: d.warnings, dark: [...d.dark].sort() }).toEqual(meta);
    const reqs = resolved(d, p);
    expect(reqs).toEqual(read("requests.json"));
    expect(localJson(reqs, d, p)).toEqual(read("local.json"));
  });
