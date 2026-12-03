// アプリ（webview）と CLI が共有する入口。JSON から SVG を作るだけで、DOM にも、ファイルにも、ネットにも触らない。node でもブラウザでも同じに動く。
// wasm（resvg・WebP）は入れない。webview ではブラウザ自身が SVG を描くため（計画の「アプリに組み込む（webview）」）。
import { readFont, type Metrics } from "@od/core/font";
import { pageNotes, toSvg, type Presentation, type ResolveImage } from "./svg.ts";

export type { Metrics, Presentation, ResolveImage };
export type FontInput = { family: string; weight?: number; data: ArrayBuffer | Uint8Array };
export type RenderedPage = {
  svg: string;
  notes: string;
  /** 描けなかったもの（知らない図形、解けなかった画像）。例外ではなくデータで返す */
  warnings: string[];
  /** ページで使う書体と太さ（"Noto Sans JP:700"）。viewer が、書体が使えているかを見るのに使う */
  fonts: string[];
};
export type Renderer = { fonts: FontInput[]; pageCount(deck: Presentation): number; renderPage(deck: Presentation, i: number): RenderedPage };

/** 書体と画像の解き方を 1 度だけ受け取り、ページごとに描く。masters は、デッキが masters を持たないとき（ページだけを渡すアプリ）に使う。
 * 行は書体の字幅で決める（fonts の TTF・OTF を読むか、metrics をそのまま使う）。WOFF・WOFF2 は metrics がなければ警告し、字幅の見積もりで決める */
export function createRenderer(o: { masters?: Presentation["masters"]; layouts?: Presentation["layouts"]; fonts?: FontInput[]; metrics?: Metrics[]; resolveImage?: ResolveImage } = {}): Renderer {
  const unmeasured: string[] = [];
  const metrics = o.metrics ?? (o.fonts ?? []).flatMap((f) => {
    const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const tag = String.fromCharCode(...data.subarray(0, 4));
    if (tag === "wOFF" || tag === "wOF2") {
      unmeasured.push(`${f.family}:${f.weight ?? 400}`);
      return [];
    }
    return [readFont(data, f.family, f.weight ?? 400)];
  });
  return {
    fonts: o.fonts ?? [],
    pageCount: (deck) => deck.slides?.length ?? 0,
    renderPage(deck, i) {
      const warnings = unmeasured.map((f) => `書体 ${f} の字幅がない（WOFF・WOFF2 は metrics を渡す。字幅の見積もりで描く）`), fonts = new Set<string>();
      const svg = toSvg(deck, i, { masters: o.masters, layouts: o.layouts, resolveImage: o.resolveImage, warnings, fonts, metrics });
      return { svg, notes: pageNotes(deck, i), warnings, fonts: [...fonts] };
    },
  };
}
