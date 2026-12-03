// 保存した Google の画像と手元の描画を、compare.test.ts と同じ読み方（見本ごとのテーマ・テンプレート）で比べる。Google を呼ばない。
// usage: bun .agents/skills/tune-svg-google/compare_pages.ts <見本> [--size large] [--pages 3,5] [--out tmp/cmp]
//   見本: parity・samples・parity-white・parity-blue・parity-template・parity-layouts。--out に Google・手元・差を並べた compare-p-NN.webp を書く。
import { join } from "node:path";
import { parseArgs } from "node:util";
import { compare, readReference } from "../../../packages/slides/src/compare.ts";
import { loadDeck, presentationOf } from "../../../packages/slides/src/engine.ts";
import { imageResolver } from "../../../packages/slides/src/html.ts";
import { fetchFonts } from "../../../packages/slides/src/raster.ts";
import type { Presentation } from "../../../packages/slides/src/svg.ts";

const ROOT = join(import.meta.dir, "../../..");
const TPL = join(ROOT, "fixtures/compare/parity-template/tpl");
// compare.test.ts の SOURCES と同じ
const SOURCES: Record<string, [string, object]> = {
  parity: ["parity/deck.json", {}],
  samples: ["samples/deck.json", {}],
  "parity-white": ["parity/deck_themes.json", { theme: "white" }],
  "parity-blue": ["parity/deck_themes.json", { theme: "blue" }],
  "parity-template": ["parity/deck_template.json", { template: TPL, themeFiles: [join(TPL, "white.json")] }],
  "parity-layouts": ["parity/deck_layouts.json", { themeFiles: [join(ROOT, "fixtures/parity/themes/layouts.json")] }],
};

const { positionals: [name], values } = parseArgs({ allowPositionals: true, options: { size: { type: "string", default: "large" }, pages: { type: "string" }, out: { type: "string" } } });
if (!name || !SOURCES[name]) throw new Error(`見本は ${Object.keys(SOURCES).join("・")} のどれか`);
const [file, more] = SOURCES[name]!;
const l = await loadDeck(join(ROOT, "fixtures", file), { copyright: "© Example", company: "Example", assetsDirs: [join(ROOT, "fixtures/assets")], ...more });
const p = presentationOf(l) as Presentation;
const dir = join(ROOT, "fixtures/compare", name);
const pages = values.pages?.split(",").map(Number);
const ref = { ...readReference(join(dir, values.size!), pages), presentation: readReference(join(dir, "medium"), pages).presentation };
const fonts = await fetchFonts(join(ROOT, "tmp/fonts"), ["Noto Sans JP", "Noto Sans Mono", "Cascadia Mono"]);
const rows = await compare(p, ref, { fonts, resolveImage: await imageResolver(p, l.deck.images), out: values.out });
for (const r of rows) console.log(`p${r.page}\t${(r.pixels.local * 100).toFixed(2)}%\t${r.structure.length} 件の形の差${r.image ? `\t${r.image}` : ""}`);
