// ライブラリが読むファイル（白紙の pptx、wasm）。組み込みのテーマは theme.ts が JSON の import で持つ（同じファイルを file でも読むと、まとめるときに 1 つにされる）。Bun の file の import にして、bun build --compile の単体バイナリにも npm の JS にも入るようにする。
// どれも、そのファイルを読めるパスになる（単体バイナリでは /$bunfs/ の中）。
import { fileURLToPath } from "node:url";
import blankPptx from "../assets/blank.pptx" with { type: "file" };
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm" with { type: "file" };
import webpWasm from "@jsquash/webp/codec/enc/webp_enc_simd.wasm" with { type: "file" };
import webpDecWasm from "@jsquash/webp/codec/dec/webp_dec.wasm" with { type: "file" };

// file の import の値はパス。Node 向けにまとめると、まとめた JS からの相対パス（./blank-….pptx）になるので、ここで解く
const path = (p: unknown): string => (/^\.\.?\//.test(p as string) ? fileURLToPath(new URL(p as string, import.meta.url)) : (p as string));
export const BUILTIN_THEMES = fileURLToPath(new URL("../themes/", import.meta.url)); // テストが組み込みのテーマのファイルを読む（まとめた JS にはない）
export const BLANK_PPTX = path(blankPptx);
export const RESVG_WASM = path(resvgWasm);
export const WEBP_WASM = path(webpWasm);
export const WEBP_DEC_WASM = path(webpDecWasm);
