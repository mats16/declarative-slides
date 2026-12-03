// デッキを 1 つの index.html にする（JSON、browser と viewer の JS、書体、画像を埋め込む）。file:// で開いても、外のファイルもネットも読まない。
// スクリプトとスタイルはハッシュで CSP に載せるので、'unsafe-inline' なしで動く。
import { createHash } from "node:crypto";
import { pickWidths, readFont } from "@od/core/font";
import { sfntTables, subsetTables, toWoff2 } from "@od/core/subset";
import { esc, type Presentation, type ResolveImage } from "./svg.ts";
import type { FontFile } from "./raster.ts";
import type { Diagnostic } from "./lint.ts";
import { VIEWER_JS } from "./viewer.gen.ts";

const SUBSET = /^Noto (Sans|Serif)( |$)/;
const sha = (s: string): string => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;

/** デッキの中の画像の参照（画像、動画、グラフ、ページの下地） */
function imageRefs(o: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(o)) for (const v of o) imageRefs(v, out);
  else if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      if ((k === "contentUrl" || k === "sourceUrl") && typeof v === "string") out.add(v);
      else imageRefs(v, out);
    }
  }
  return out;
}

/** fonts はページで使う書体のファイル（fetchFonts の結果）。resolveImage は、画像の参照を data: の URL（か https の URL）にする。diagnostics は lint の結果（viewer がページごとに見せる） */
export function toHtml(deck: Presentation, opts: { fonts: FontFile[]; resolveImage?: ResolveImage; title?: string; diagnostics?: Diagnostic[] }): string {
  const images: Record<string, string> = {};
  for (const ref of imageRefs([deck.slides, deck.masters, deck.layouts])) {
    const u = opts.resolveImage?.(ref);
    if (u && /^(data:image\/|https?:\/\/)/i.test(u)) images[ref] = u;
  }
  const origins = new Set(Object.values(images).filter((u) => /^https?:/i.test(u)).map((u) => new URL(u).origin));
  // デッキの字（JSON の字はデッキの文字をすべて含む）と箇条書きの印だけを埋め込む。行はこの字幅で決める（CLI の画像と同じ行）
  const used = new Set([...JSON.stringify(deck), "●"]);
  const metrics = opts.fonts.map((f) => pickWidths(readFont(f.data, f.family, f.weight), used));
  const css = opts.fonts.map((f) => {
    // 字形を絞るのは、名前を保ったまま絞れると許諾を確かめた書体だけ（SIL OFL の予約名を名前に含まない Noto。Cascadia は「Cascadia Code」を予約する）。
    // ほかの書体は中身を変えずに WOFF2 にする（形式を変えるだけなら名前を保てる）。CFF の書体（OTTO）は glyf がないので、これも丸ごと。
    // shortcut: 許諾を確かめた書体は Noto だけ。ほかのテーマの書体を使うときは、その許諾を読んで SUBSET に足す
    const ts = (SUBSET.test(f.family) && subsetTables(f.data, used)) || sfntTables(f.data);
    const src = Buffer.from(toWoff2(ts)).toString("base64");
    return `@font-face{font-family:'${f.family.replace(/['\\]/g, "")}';font-weight:${f.weight};src:url(data:font/woff2;base64,${src}) format('woff2')}`;
  }).join("") + "html,body{margin:0;height:100%}#od-root{height:100%}";
  const js = VIEWER_JS.replace(/<\/script/gi, "<\\/script");
  const data = JSON.stringify({ deck, images, metrics, diagnostics: opts.diagnostics ?? [] }).replace(/</g, "\\u003c"); // </script> で JSON が切れないように
  const csp = [`default-src 'none'`, `script-src ${sha(js)}`, `style-src ${sha(css)}`, `font-src data:`, `img-src data: ${[...origins].join(" ")}`.trim()].join("; ");
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp.replace(/"/g, "&quot;")}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title ?? String(deck.title ?? "slides"))}</title>
<style>${css}</style></head>
<body><div id="od-root"></div>
<script type="application/json" id="od-data">${data}</script>
<script>${js}</script>
</body></html>
`;
}
