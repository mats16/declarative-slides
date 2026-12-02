// アプリ（webview）と CLI が共有する入口。JSON から SVG を作るだけで、DOM にも、ファイルにも、ネットにも触らない。node でもブラウザでも同じに動く。
// wasm（resvg・WebP）は入れない。webview ではブラウザ自身が SVG を描くため（計画の「アプリに組み込む（webview）」）。
import { pageNotes, toSvg, type Presentation, type ResolveImage } from "./svg.ts";

export type { Presentation, ResolveImage };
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

/** 書体と画像の解き方を 1 度だけ受け取り、ページごとに描く。masters は、デッキが masters を持たないとき（ページだけを渡すアプリ）に使う */
export function createRenderer(o: { masters?: Presentation["masters"]; layouts?: Presentation["layouts"]; fonts?: FontInput[]; resolveImage?: ResolveImage } = {}): Renderer {
  return {
    fonts: o.fonts ?? [],
    pageCount: (deck) => deck.slides?.length ?? 0,
    renderPage(deck, i) {
      const warnings: string[] = [], fonts = new Set<string>();
      const svg = toSvg(deck, i, { masters: o.masters, layouts: o.layouts, resolveImage: o.resolveImage, warnings, fonts });
      return { svg, notes: pageNotes(deck, i), warnings, fonts: [...fonts] };
    },
  };
}
