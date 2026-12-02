// SVG を画像（WebP の品質 80）にする。resvg と WebP の符号器は wasm なので、node でも Bun でも native のモジュールなしで動く。
// 書体は渡したファイルだけを使う（OS の書体を読まない）。要る書体がなければ止め、代わりの書体では描かない。
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { FONT, MONO_DEFAULT } from "@od/core/brand";
import { OdError } from "@od/core/errors";
import { toSvg, type Presentation, type ResolveImage } from "./svg.ts";
import { RESVG_WASM, WEBP_WASM } from "./assets.ts";

export type Size = "large" | "medium" | "small";
export const SIZES: Record<Size, [number, number]> = { large: [1600, 900], medium: [800, 450], small: [200, 113] };
export const QUALITY = 80; // AI が目で見る画像は品質 80 に固定する（計画の「決めたこと」）
export type FontFile = { family: string; weight: number; data: Uint8Array };
export type ImageEntry = { page: number; mimeType: "image/webp"; data: string };

let ready: Promise<(rgba: Uint8Array, w: number, h: number) => Promise<Uint8Array>> | null = null;

/** wasm を 1 度だけ読む */
function codecs(): Promise<(rgba: Uint8Array, w: number, h: number) => Promise<Uint8Array>> {
  ready ??= (async () => {
    await initWasm(readFileSync(RESVG_WASM));
    const webp = await import("@jsquash/webp/encode.js");
    // node では fetch で wasm を読めないので、コンパイルしたモジュールを渡す（jsquash は SIMD のある環境で simd 版を選ぶ。node 16.4 以降と Bun は SIMD がある）
    const mod = new WebAssembly.Module(readFileSync(WEBP_WASM));
    await (webp.init as unknown as (m: WebAssembly.Module) => Promise<unknown>)(mod);
    return async (rgba, w, h) => new Uint8Array(await webp.default({ data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width: w, height: h, colorSpace: "srgb" } as ImageData, { quality: QUALITY }));
  })();
  return ready;
}

/** 要る書体（"family:weight"）がすべて fonts にあるかを見る。なければ止める */
export function checkFonts(need: Iterable<string>, fonts: FontFile[]): void {
  const have = new Set(fonts.map((f) => `${f.family}:${f.weight}`));
  const missing = [...need].filter((k) => !have.has(k));
  if (missing.length) throw new OdError(`書体のファイルがない: ${missing.join("、")}（fetchFonts で取ってくるか、fonts に渡す。代わりの書体では描かない）`);
}

/** SVG を width × height の WebP にする。need を渡すと、先に書体がそろっているかを見る */
export async function rasterize(svg: string, opts: { size?: Size | [number, number]; fonts: FontFile[]; need?: Iterable<string> }): Promise<Uint8Array> {
  const [w, h] = Array.isArray(opts.size) ? opts.size : SIZES[opts.size ?? "medium"];
  if (opts.need) checkFonts(opts.need, opts.fonts);
  const encode = await codecs();
  // 外側の svg の width・height を描く大きさにする（200 × 113 のように 16:9 から少し外れる大きさも、そのまま埋める）
  const sized = svg.replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/, `<svg$1 width="${w}" height="${h}" preserveAspectRatio="none"`);
  const r = new Resvg(sized, {
    fitTo: { mode: "original" },
    font: { fontBuffers: opts.fonts.map((f) => f.data), defaultFontFamily: opts.fonts[0]?.family ?? FONT, loadSystemFonts: false } as never,
  });
  const img = r.render();
  try {
    return await encode(img.pixels, img.width, img.height);
  } finally {
    img.free();
    r.free();
  }
}

/** Google に運ぶ SVG を PNG にする。画像用の既存 wasm を使い、外部プログラムを呼ばない。 */
export async function svgToPng(svg: string): Promise<Uint8Array> {
  await codecs();
  const r = new Resvg(svg, { fitTo: { mode: "width", value: 1600 }, font: { loadSystemFonts: false } as never });
  try {
    const img = r.render();
    try { return img.asPng(); } finally { img.free(); }
  } finally { r.free(); }
}

/** デッキのページを画像にする。out を渡すとファイル（p-01.webp …）に書いてパスを返し、なければ base64 の並びを返す */
export async function renderImages(deck: Presentation, opts: { size?: Size; pages?: number[]; fonts: FontFile[]; resolveImage?: ResolveImage; out: string; warnings?: string[] }): Promise<string[]>;
export async function renderImages(deck: Presentation, opts: { size?: Size; pages?: number[]; fonts: FontFile[]; resolveImage?: ResolveImage; out?: undefined; warnings?: string[] }): Promise<ImageEntry[]>;
export async function renderImages(deck: Presentation, opts: { size?: Size; pages?: number[]; fonts: FontFile[]; resolveImage?: ResolveImage; out?: string; warnings?: string[] }): Promise<string[] | ImageEntry[]> {
  const n = deck.slides?.length ?? 0;
  const pages = opts.pages ?? Array.from({ length: n }, (_, i) => i + 1);
  const bad = pages.filter((p) => !Number.isInteger(p) || p < 1 || p > n);
  if (bad.length) throw new OdError(`ページ ${bad.join(", ")} はない（${n} ページ）`);
  const svgs = pages.map((p) => {
    const fonts = new Set<string>();
    const svg = toSvg(deck, p - 1, { resolveImage: opts.resolveImage, warnings: opts.warnings, fonts });
    checkFonts(fonts, opts.fonts); // 描く前に、すべてのページの書体を見る
    return svg;
  });
  const imgs: Uint8Array[] = [];
  for (const svg of svgs) imgs.push(await rasterize(svg, { size: opts.size, fonts: opts.fonts }));
  if (opts.out === undefined) return imgs.map((d, i) => ({ page: pages[i]!, mimeType: "image/webp" as const, data: Buffer.from(d).toString("base64") }));
  mkdirSync(opts.out, { recursive: true });
  const width = String(Math.max(n, 10)).length;
  return imgs.map((d, i) => {
    const f = join(opts.out!, `p-${String(pages[i]).padStart(width, "0")}.webp`);
    writeFileSync(f, d);
    return f;
  });
}

/** Google Fonts から書体（通常と太字）の TTF を cacheDir に取ってきて読む。取ってあればネットを使わない。取れなければ止める */
export async function fetchFonts(cacheDir: string, families: string[] = [FONT, MONO_DEFAULT], weights: number[] = [400, 700]): Promise<FontFile[]> {
  mkdirSync(cacheDir, { recursive: true });
  const file = (f: string, w: number): string => join(cacheDir, `${f.replace(/[^A-Za-z0-9]/g, "")}-${w}.ttf`);
  const want = families.flatMap((f) => weights.map((w) => [f, w] as const));
  const missing = want.filter(([f, w]) => !existsSync(file(f, w)));
  if (missing.length) {
    const fams = [...new Set(missing.map(([f]) => f))];
    const url = `https://fonts.googleapis.com/css2?${fams.map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@${weights.join(";")}`).join("&")}`;
    let css: string;
    try {
      const r = await fetch(url); // User-Agent を付けないと、Google Fonts は太さごとの TTF を 1 つずつ返す
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      css = await r.text();
    } catch (e) {
      throw new OdError(`書体を取れなかった（${fams.join("、")}。${(e as Error).message}）。${cacheDir} に ${missing.map(([f, w]) => file(f, w).split(/[\\/]/).pop()).join("、")} を置けば、ネットなしで描ける`);
    }
    for (const block of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
      const fam = /font-family:\s*'([^']+)'/.exec(block)?.[1], w = Number(/font-weight:\s*(\d+)/.exec(block)?.[1]), src = /src:\s*url\(([^)]+)\)/.exec(block)?.[1];
      if (!fam || !src || !missing.some(([f, x]) => f === fam && x === w)) continue;
      const r = await fetch(src);
      const buf = new Uint8Array(await r.arrayBuffer());
      const magic = new TextDecoder("latin1").decode(buf.slice(0, 4));
      if (!r.ok || !(magic === "\u0000\u0001\u0000\u0000" || magic === "OTTO" || magic === "true")) throw new OdError(`書体のファイルが壊れている（${fam} ${w}: ${src}）`);
      writeFileSync(file(fam, w), buf);
    }
  }
  return want.map(([f, w]) => {
    if (!existsSync(file(f, w))) throw new OdError(`書体 ${f}（太さ ${w}）を Google Fonts で見つけられなかった`);
    return { family: f, weight: w, data: new Uint8Array(readFileSync(file(f, w))) };
  });
}

/** PNG（Google の画像）を WebP の品質 80 にする。PNG は resvg でほどく（同じ大きさで描くので、画素は変わらない）。 */
export async function pngToWebp(png: Uint8Array): Promise<{ data: Uint8Array; width: number; height: number }> {
  if (png.length < 24 || new TextDecoder("latin1").decode(png.slice(1, 4)) !== "PNG") throw new OdError("PNG でない画像を受け取った");
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const w = v.getUint32(16), h = v.getUint32(20);
  const encode = await codecs();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image width="${w}" height="${h}" href="data:image/png;base64,${Buffer.from(png).toString("base64")}"/></svg>`;
  const r = new Resvg(svg, { fitTo: { mode: "original" }, font: { loadSystemFonts: false } as never });
  const img = r.render();
  try {
    return { data: await encode(img.pixels, img.width, img.height), width: w, height: h };
  } finally {
    img.free();
    r.free();
  }
}
