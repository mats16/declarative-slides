// ライブラリが読むファイル（組み込みのテーマ、白紙の pptx、wasm）。Bun の file の import にして、bun build --compile の単体バイナリにも npm の JS にも入るようにする。
// どれも、そのファイルを読めるパスになる（単体バイナリでは /$bunfs/ の中）。
import { fileURLToPath } from "node:url";
import blue from "../themes/blue.json" with { type: "file" };
import navy from "../themes/navy.json" with { type: "file" };
import white from "../themes/white.json" with { type: "file" };
import blankPptx from "../assets/blank.pptx" with { type: "file" };
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm" with { type: "file" };
import webpWasm from "@jsquash/webp/codec/enc/webp_enc_simd.wasm" with { type: "file" };
import webpDecWasm from "@jsquash/webp/codec/dec/webp_dec.wasm" with { type: "file" };

// JSON の import の型は中身になるが、file の import の値はパス。Node 向けにまとめると、まとめた JS からの相対パス（./navy-….json）になるので、ここで解く
const path = (p: unknown): string => (/^\.\.?\//.test(p as string) ? fileURLToPath(new URL(p as string, import.meta.url)) : (p as string));
export const BUILTIN_THEME_FILES: Record<string, string> = { blue: path(blue), navy: path(navy), white: path(white) };
export const BLANK_PPTX = path(blankPptx);
export const RESVG_WASM = path(resvgWasm);
export const WEBP_WASM = path(webpWasm);
export const WEBP_DEC_WASM = path(webpDecWasm);
