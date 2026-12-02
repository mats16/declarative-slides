// デッキを 1 つの index.html にする（JSON、browser と viewer の JS、書体、画像を埋め込む）。file:// で開いても、外のファイルもネットも読まない。
// スクリプトとスタイルはハッシュで CSP に載せるので、'unsafe-inline' なしで動く。
import { createHash } from "node:crypto";
import { esc, type Presentation, type ResolveImage } from "./svg.ts";
import type { FontFile } from "./raster.ts";
import { VIEWER_JS } from "./viewer.gen.ts";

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

/** fonts はページで使う書体のファイル（fetchFonts の結果）。resolveImage は、画像の参照を data: の URL（か https の URL）にする */
export function toHtml(deck: Presentation, opts: { fonts: FontFile[]; resolveImage?: ResolveImage; title?: string }): string {
  const images: Record<string, string> = {};
  for (const ref of imageRefs(deck.slides)) {
    const u = opts.resolveImage?.(ref);
    if (u && /^(data:image\/|https?:\/\/)/i.test(u)) images[ref] = u;
  }
  const origins = new Set(Object.values(images).filter((u) => /^https?:/i.test(u)).map((u) => new URL(u).origin));
  // shortcut: 書体を丸ごと埋め込む（Noto Sans JP は 1 太さで約 5 MB）。使う字だけに絞った WOFF2 にするのは後の段階
  const css = opts.fonts.map((f) => `@font-face{font-family:'${f.family.replace(/['\\]/g, "")}';font-weight:${f.weight};src:url(data:font/ttf;base64,${Buffer.from(f.data).toString("base64")}) format('truetype')}`).join("")
    + "html,body{margin:0;height:100%}#od-root{height:100%}";
  const js = VIEWER_JS.replace(/<\/script/gi, "<\\/script");
  const data = JSON.stringify({ deck, images }).replace(/</g, "\\u003c"); // </script> で JSON が切れないように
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
