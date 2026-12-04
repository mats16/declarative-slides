// 版面・色の役割・部品の定数（ai-desktools の build_slides.py の 51〜130 行と 1166〜1263 行から写した）。値を変えるときは Python の見本も作り直す。
import { RULE, TEXT, WHITE } from "@od/core/brand";
import navy from "../themes/navy.json" with { type: "json" };

export const BLANK = "Content E - Blank";
export const MONO_EM = 0.586;
export const EMU = 914400;
export const INSET = 0.1;
export const PAD = 0.08;
export const CORNER_RADIUS = 0.1;
export const TERM_BAR = 0.3, TERM_GAP = 6;
export const TERM_LIGHTS = ["FF5F57", "FEBC2E", "28C840"] as const;
export const X = 0.6, W = 12.13; // 版面のほかの位置は layouts.ts（テーマの pageLayouts・footer で変わる）
export const BAND_PAD_X = 0.25, BAND_PAD_Y = 0.2;
export const NUM: Record<string, [number, number]> = { xsmall: [0.22, 9], small: [0.3, 11], medium: [0.36, 14], large: [0.48, 18] };
export const NUM_SHAPES = ["ellipse", "round_rectangle"] as const;
export const CORNERS = ["round", "square", "pill"] as const;
/** カードの帯（edge）を置ける辺と、帯の太さ（in）。 */
export const CARD_EDGES = ["left", "top"] as const;
export const CARD_EDGE_W = 0.06;
/** card・label の JSON の shape の値。pill は短い辺の半分の丸み。 */
export const BOX_SHAPES = ["rectangle", "round_rectangle", "pill"] as const;
export const PILL_MAX = 1.2;
export const EMPH_PT = 2;

// ---- 色の役割。テーマの色の枠の名前 ----
export const NAVY = "DARK1", BG = "LIGHT1", RED_ON_NAVY = "DARK2", PANEL = "LIGHT2";
export const NAVY_BLOCK = "ACCENT1", GA = "ACCENT2", RED_TEXT = "ACCENT3", PREVIEW = "ACCENT4";
export const SUB = "ACCENT5", OSS = "ACCENT6", RED = "HYPERLINK";
export const RED_SOFT = "FFECE8", STAGE_TEXT = "0B2026", DECOR = "6B8089";
export { RULE, TEXT, WHITE };
export const FIXED: Record<string, string> = { TEXT, RULE, RED_SOFT, STAGE_TEXT, DECOR };
export const NAMED: Record<string, string> = { HEAD: NAVY, CARD: WHITE, SUB_ON_NAVY: RULE, ON_RED: WHITE };
export const HEAD = "HEAD", CARD = "CARD", SUB_ON_NAVY = "SUB_ON_NAVY", ON_RED = "ON_RED";
export const THEME_PROP = "adf.theme";
export const THEMES_DIR = "Themes";
export const THEME_KEYS = ["description", "font", "mono", "copyright", "company", "colors", "footer", "pageLayouts", "cover", "section"] as const;
export const BAR_MARK = "ai-deck-factory bar";
export const LAYOUT_MARK = /ai-deck-factory layout=(cover|section):(\d+)(?: w=([\d.]+))?(?: tone=(dark|accent|light))?(?: pageLayout=([a-z0-9-]+))?/;
export const TONES: Record<string, [string, string, string, string]> = {
  dark: [WHITE, RED_ON_NAVY, DECOR, SUB_ON_NAVY],
  accent: [WHITE, NAVY, NAVY, NAVY],
  light: [HEAD, RED_TEXT, DECOR, SUB],
};
export const PUBLIC_PREVIEW = "99DDC7";
export const STAGE_FILL: Record<string, string> = { GA, "Public Preview": PUBLIC_PREVIEW, Beta: PREVIEW, "Private Preview": PREVIEW, OSS };
export const SLOTS = ["DARK1", "LIGHT1", "DARK2", "LIGHT2", "ACCENT1", "ACCENT2", "ACCENT3", "ACCENT4", "ACCENT5", "ACCENT6", "HYPERLINK", "FOLLOWED_HYPERLINK"] as const;
export const ROLE: Record<string, string> = { NAVY, BG, RED_ON_NAVY, PANEL, NAVY_BLOCK, GA, RED_TEXT, PREVIEW, SUB, OSS, RED };
export const FOLLOWED = "954F72";
/** 組み込みの navy の 12 の枠。テーマが書かない役割はこの色。 */
export const VISUAL: Record<string, string> = {
  ...Object.fromEntries(Object.entries(ROLE).map(([r, s]) => [s, (navy.colors as Record<string, string>)[r]!])),
  FOLLOWED_HYPERLINK: FOLLOWED,
};

// ---- JSON のページの形（slides/v1） ----
export const API_VERSION = "slides/v1";
export const KINDS = ["deck", "page", "component", "theme"] as const;
export const COLOR_NAMES = ["NAVY", "BG", "RED_ON_NAVY", "PANEL", "NAVY_BLOCK", "GA", "RED_TEXT", "PREVIEW", "SUB", "OSS", "RED", "WHITE", "PUBLIC_PREVIEW",
  "TEXT", "RULE", "RED_SOFT", "STAGE_TEXT", "DECOR", "HEAD", "CARD", "SUB_ON_NAVY", "ON_RED"] as const;
/** 色の名前 → build_slides.py の同じ名前の値（spec_color。globals()[c]）。 */
export const COLOR_VALUE: Record<string, string> = {
  NAVY, BG, RED_ON_NAVY, PANEL, NAVY_BLOCK, GA, RED_TEXT, PREVIEW, SUB, OSS, RED, WHITE, PUBLIC_PREVIEW,
  TEXT, RULE, RED_SOFT, STAGE_TEXT, DECOR, HEAD, CARD, SUB_ON_NAVY, ON_RED,
};
export const ON_FILL: Record<string, [string, string]> = { NAVY: ["WHITE", "RED_ON_NAVY"], NAVY_BLOCK: ["WHITE", "RED_ON_NAVY"], RED: ["ON_RED", "ON_RED"], OSS: ["WHITE", "WHITE"] };
export const ALIGN: Record<string, string> = { left: "START", center: "CENTER", right: "END" };
export const VALIGN: Record<string, string> = { top: "TOP", middle: "MIDDLE", bottom: "BOTTOM" };
export const SHAPES: Record<string, string> = Object.fromEntries(["RECTANGLE", "ROUND_RECTANGLE", "ELLIPSE", "CHEVRON", "HOME_PLATE", "FOLDED_CORNER", "CAN"].map((k) => [k.toLowerCase(), k]));
export const GAP_BODY = 0.3, GAP = 0.24, GAP_ARROW = 0.6, ARROW_PAD = 0.08;
export const BOX_IN = 0.08;
export const EDGED = ["card", "box", "label", "code", "stat", "table"] as const;
export const MARK_CLEAR = 0.03, U_GAP = 0.25, NUM_END = 0.15, HEAD_IN = 0.09, LABEL_GAP = 0.04;
export const MARK = 0.36, MARK_IMG = 0.5, MARK_IN = 0.18, MARK_GAP = 0.14;
export const STAT_PAD = 0.2, HEAD_GAP = 0.06;
export const LIST_GAP = 0.16;
export const MARK_TOP = 0.29, MARK_END = 0.22;
export const G_HEAD = 2.2, G_NOTE = 2.4, G_COL = 1.0, G_COL_MIN = 0.4, G_BAR = 0.42, G_LANE = 0.06, G_PAD = 0.1, G_INSET = 0.04, G_GROW = 0.4;
export const G_MARK = 0.2, G_MARK_GAP = 0.06;
export const B_H = 2.6, B_LABEL = 0.3, B_FILL = 0.6, B_MAX = 1.2, B_ROW = 0.42, B_BAR = 0.28, B_LINE = 0.8, B_LINE_GAP = 0.1, B_DOT = 0.1;
export const B_GROUP = 0.8, B_GAP = 0.04, B_SEG = 0.02, B_KEY = 0.14, B_KEY_GAP = 0.24;
export const B_VMAX = 1e15, B_DRAW = 1e-4;
export const B_SERIES: [string, string][] = [["NAVY", "WHITE"], ["OSS", "WHITE"], ["GA", "STAGE_TEXT"], ["SUB", "WHITE"]];
export const TABLE_BORDERS = ["rows", "grid", "none"] as const;
export const SITE: Record<string, number> = { top: 0, left: 1, bottom: 2, right: 3 };
export const CONNECT = ["text", "label", "card", "stat", "code", "box"] as const;
export const OUTLINE = ["text", "box"] as const;
export const NO_SIZE = ["icon", "num", "arrow"] as const;
export const VALIGN_LAST = '"valign": "middle" は、ページの本文の最後の row だけに書ける（余った高さの真ん中に置く）';
export const CONTAINERS = ["row", "stack", "grid", "frame"] as const;
export const NO_ESC = [...CONTAINERS, "list"] as const;
export const NO_H = ["row", "stack", "grid", "gantt", "list"] as const;
export const STRETCH = ["card", "stat", "box", "label", "code", "frame", "stack"] as const;
export const GANTT_STATUS: Record<string, string> = { plan: "NAVY", tbd: "CARD", done: "PANEL", hot: "RED_SOFT" };
export const HEAD_PT = 11;
export const CARD_DOWN = 0.09, CARD_END = 0.13;
