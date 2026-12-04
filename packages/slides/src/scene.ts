// 文字の行を決める（presentations.get の形の文字 → 行・ベースライン・字の書体と幅）。SVG・ブラウザー・lint はこの結果を描くだけで、形式ごとに折り返さない。
// 字幅は渡した書体のファイルから読む（Metrics）。書体を渡さないとき（書体のないアプリの下書き）だけ、字幅の見積もり（emWidth）を使う。
import { FONT, MONO_DEFAULT } from "@od/core/brand";
import type { Metrics } from "@od/core/font";
import { NO_HEAD, OPEN_BRACKET, emWidth } from "@od/core/text";

// biome-ignore lint: presentations.get の JSON は形がゆるいので、読むところだけを見る
type Obj = Record<string, any>;

const EMU_PT = 12700;
export const pt = (d: Obj | undefined): number => (d?.magnitude ? (d.unit === "PT" ? d.magnitude : d.magnitude / EMU_PT) : 0);
/** Google は楕円の文字を、内接する四角のさらに 0.1 in 内側に置く（build_slides.py の text の注） */
export function shapeTextFrame(type: string | undefined, b: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const k = type === "ELLIPSE" ? Math.SQRT1_2 : 1, inset = 7.2;
  return { x: b.x + (b.w * (1 - k)) / 2 + TEXT_X, y: b.y + (b.h * (1 - k)) / 2 + inset, w: b.w * k - 2 * TEXT_X, h: b.h * k - 2 * inset };
}
/** 文字の枠と表のセルの、字の左右の余白（pt）。API の値は 7.2 pt（0.1 in）だが、Google は左ぞろえの字を左に、右ぞろえの字を右に 0.4 pt ほど寄せて描く。
 * Google の large の画像（6 つの見本の 89 ページ）で 6.6〜7.2 を振り、6.79 がいちばん差が少なかった（2026-12-03。docs/rendering.md） */
export const TEXT_X = 6.79;

export const LINE = 1.2; // 行の高さ（字の大きさに対する倍率。measure.ts の specTextH と同じ）
const MONO = new Set([MONO_DEFAULT, "Cascadia Code", "Fira Code", "JetBrains Mono", "Roboto Mono", "Source Code Pro", "Courier New", "Consolas"]);
// 行頭に置かない字。Google は小書きのかなと長音も行頭に置かない（parity p19 の Google の画像。Chrome の既定より厳しい）
const NO_START = new Set(NO_HEAD);
// 通貨の記号も行末に置かない。Google は「¥」と続く数字の間で切らない（UAX #14 の PR × NU。差分テストの見本で見た）
const NO_END = new Set([...OPEN_BRACKET, ..."¥￥＄£￡€₩￦₹"]);
// Google は行に収めるかを決めるとき、kern を書体の値の KERN_FIT 倍だけ数え、その幅が箱（余白 7.2 pt）を 0.89 pt 超えるまで収める。
// 行の幅を engine より o pt 狭くした 396 枠（fixtures/fit、書体・太さ・9〜24 pt・英字とカタカナ）を Google で組み、kern を 0.7〜1 倍で振った。
// Google と送る枠が違うのは 1 倍で 25 枠、0.81〜0.85 倍で 8〜9 枠（2026-12-04。docs/rendering.md）。描く幅は書体の kern のまま（描く側が字を詰める）
const KERN_FIT = 0.83;
// 余白の 7.2 pt から TEXT_X に広げた幅は、収める余裕から引く（行の切れ目は変えない）
const FIT = 0.89 - 2 * (7.2 - TEXT_X);

export type Run = { text: string; st: Obj };
export type Para = { runs: Run[]; ps: Obj; bullet: boolean };
export function paragraphs(text: Obj | undefined): Para[] {
  const out: Para[] = [];
  for (const te of text?.textElements ?? []) {
    if (te.paragraphMarker) out.push({ runs: [], ps: te.paragraphMarker.style ?? {}, bullet: !!te.paragraphMarker.bullet });
    else if (te.textRun || te.autoText) {
      if (!out.length) out.push({ runs: [], ps: {}, bullet: false });
      const r = te.textRun ?? te.autoText;
      out[out.length - 1]!.runs.push({ text: r.content ?? "", st: r.style ?? {} });
    }
  }
  for (const p of out) { // 段落の終わりの改行は描かない
    const last = p.runs[p.runs.length - 1];
    if (last) last.text = last.text.replace(/\n$/, "");
  }
  return out;
}
export const family = (st: Obj): string => (st.weightedFontFamily?.fontFamily ?? st.fontFamily ?? FONT).replace(/['"\\;]/g, "");
export const size = (st: Obj): number => pt(st.fontSize) || 14;
// Google が太字を普通の太さで描く書体（fixtures/fit の等幅の太字。9〜24 pt で同じ。2026-12-04）
const NO_BOLD = new Set([MONO_DEFAULT]);
export const weight = (st: Obj): number => (!NO_BOLD.has(family(st)) && ((st.weightedFontFamily?.weight ?? 400) >= 600 || st.bold) ? 700 : 400);
/** 描く字の大きさ（上付き・下付きは小さくする） */
export const drawSize = (st: Obj): number => (st.baselineOffset === "SUPERSCRIPT" || st.baselineOffset === "SUBSCRIPT" ? size(st) * 0.6 : size(st));

/** 渡した書体のファイルの字幅。字がその書体になければ、字を持つほかの書体で描く（同じ太さを優先し、選んだ書体と太さを名指しする） */
export class Faces {
  private by = new Map<string, Metrics>();
  private list: Metrics[];
  /** 書体にもほかの書体にもない字（字ごとに 1 度だけ warn に渡す） */
  private missing = new Set<string>();
  private warn: (m: string) => void;
  constructor(list: Metrics[], warn: (m: string) => void = () => {}) {
    this.list = list;
    this.warn = warn;
    for (const m of list) this.by.set(`${m.family}:${m.weight}`, m);
  }
  /** 字 c を描く書体、1 pt あたりの幅、選んだ太さ */
  glyph(c: string, fam: string, w: number): [string, number, number] {
    const own = this.by.get(`${fam}:${w}`);
    if (!own) return [fam, emWidth(c, MONO.has(fam), w >= 700), w]; // 書体がない（書体の確かめで止まる）か、書体を渡していない下書き
    if (c in own.widths) return [fam, own.widths[c]! / own.upem, w];
    const alt = this.list.find((m) => m.weight === w && c in m.widths) ?? this.list.find((m) => c in m.widths);
    if (alt) return [alt.family, alt.widths[c]! / alt.upem, alt.weight];
    if (!this.missing.has(c) && /\S/u.test(c)) {
      this.missing.add(c);
      this.warn(`字「${c}」（U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}）を描ける書体がない（${fam}）`);
    }
    return [fam, emWidth(c, MONO.has(fam), w >= 700), w];
  }
  /** glyph で選んだ書体 fam・太さ w で、字 a に b が続くときの a の送り幅の増減（1 pt あたり。GPOS の kern） */
  kern(a: string, b: string, fam: string, w: number): number {
    const m = this.by.get(`${fam}:${w}`);
    return m ? (m.kern?.[a + b] ?? 0) / m.upem : 0;
  }
  /** 書体の ascent・descent（字の大きさに対する割合）。書体がなければ Noto Sans JP の値 */
  vertical(fam: string, w: number): [number, number] {
    const m = this.by.get(`${fam}:${w}`) ?? this.by.get(`${fam}:400`);
    return m ? [m.ascent / m.upem, m.descent / m.upem] : [1.16, 0.288];
  }
}

/** 行の中の、同じ書式・同じ書体の字の並び。w は幅（pt） */
export type Piece = { text: string; st: Obj; family: string; weight: number; w: number };
/** big は行でいちばん大きい字（pt）。top・base は箱の上からの位置（上下の寄せの前） */
export type Line = { pieces: Piece[]; w: number; big: number; top: number; height: number; base: number; indent: number; first: boolean; para: Para };

/** runs を幅 avail（pt）で折り返す。英数字の語は、行より長いときだけ字で切る。字の幅は続く字との kern を含む（行の終わりの字は含まない） */
function wrap(faces: Faces, runs: Run[], avail: number): Piece[][] {
  // kr は最後の字の幅に含めた、続く字との kern。行の終わりに来たら引く
  // brk: 行より長い語を字で切った最初の字。Google は語を次の行の頭から置き、そこでも入らない分だけ字で切る（CSS の overflow-wrap: break-word と同じ）
  // k は w に含めた kern の和（収めるかの判定で KERN_FIT 倍にする）
  type Tok = { pieces: Piece[]; w: number; k: number; space: boolean; head: string; tail: string; kr: number; brk?: boolean };
  const over = (w: number, k: number) => w - (1 - KERN_FIT) * k > avail + FIT;
  const toks: (Tok | null)[] = []; // null は手の改行
  const kr = new Map<Piece, number>();
  for (const r of runs) {
    const sz = drawSize(r.st), fam = family(r.st), wt = weight(r.st);
    const all = [...r.text], gs = all.map((c) => faces.glyph(c, fam, wt));
    // 同じ書式・同じ書体の続く字だけを詰める（Google も Chrome も書式の切れ目では詰めない）
    const ks = all.map((c, i) => { const g = gs[i]!, n = gs[i + 1]; return n && n[0] === g[0] && n[2] === g[2] ? faces.kern(c, all[i + 1]!, g[0], g[2]) * sz : 0; });
    let at = 0;
    for (const s of r.text.match(/[\v\n]|[!-~]+| +|[^]/gu) ?? []) {
      const n = [...s].length, i0 = at;
      at += n;
      if (s === "\v" || s === "\n") { toks.push(null); continue; }
      const cs = [...s].map((c, j) => { const [f, em, weight] = gs[i0 + j]!; return { c, f, weight, w: em * sz + ks[i0 + j]!, k: ks[i0 + j]! }; });
      const kl = cs[cs.length - 1]!.k, tw = cs.reduce((a, x) => a + x.w, 0) - kl, tk = cs.reduce((a, x) => a + x.k, 0) - kl;
      // 行に収まらない語は字で切れるようにする（Google も字で切る）
      const parts = over(tw, tk) && cs.length > 1 && s.trim() ? cs.map((x) => [x]) : [cs];
      parts.forEach((p, j0) => {
        const pieces: Piece[] = p.map((x) => ({ text: x.c, st: r.st, family: x.f, weight: x.weight, w: x.w }));
        pieces.forEach((q, j) => kr.set(q, p[j]!.k));
        toks.push({ pieces, w: p.reduce((a, x) => a + x.w, 0), k: p.reduce((a, x) => a + x.k, 0), space: !s.trim(), head: p[0]!.c, tail: p[p.length - 1]!.c, kr: p[p.length - 1]!.k, brk: parts.length > 1 && j0 === 0 });
      });
    }
  }
  const lines: Tok[][] = [[]];
  let cur = 0, curK = 0, soft = false; // soft: 折り返して始めた行（先頭の空白は描かない）
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!t) { lines.push([]); cur = curK = 0; soft = false; continue; }
    const ln = lines[lines.length - 1]!;
    if (!t.space && cur > 0 && ((t.brk && ln.some((q) => !q.space && !NO_END.has(q.tail))) || over(cur + t.w - t.kr, curK + t.k - t.kr))) {
      // 行頭に置かない字の前・行末に置かない字の後では切らず、切れる所まで戻って次の行に送る。戻れなければその場で切る
      const head = (k: number) => (k === ln.length ? t : ln[k]!).head;
      let k = ln.length;
      while (k > 0 && !ln[k - 1]!.space && (NO_START.has(head(k)) || NO_END.has(ln[k - 1]!.tail))) k--;
      const next = [...ln.splice(k || ln.length), t];
      while (next[0]!.space) next.shift();
      // 禁則で送った字が語の場所を狭めたときは、語を字ごとに戻して次の行で判定し直す
      if (over(next.reduce((a, x) => a + x.w, 0) - t.kr, next.reduce((a, x) => a + x.k, 0) - t.kr) && t.pieces.length > 1) {
        next.pop();
        toks.splice(i, 1, ...t.pieces.map((p) => ({ pieces: [p], w: p.w, k: kr.get(p)!, space: false, head: p.text, tail: p.text, kr: kr.get(p)! })));
        i--;
      }
      lines.push(next);
      cur = next.reduce((a, x) => a + x.w, 0);
      curK = next.reduce((a, x) => a + x.k, 0);
      soft = true;
      continue;
    }
    if (soft && cur === 0 && t.space) continue;
    ln.push(t);
    cur += t.w;
    curK += t.k;
  }
  return lines.map((ln) => {
    const out: Piece[] = [], ps = ln.flatMap((t) => t.pieces);
    const last = ps[ps.length - 1];
    if (last) ps[ps.length - 1] = { ...last, w: last.w - kr.get(last)! }; // 行の終わりの字は、次の行の字と詰めない
    for (const p of ps) {
      const last = out[out.length - 1];
      if (last && last.st === p.st && last.family === p.family && last.weight === p.weight) { last.text += p.text; last.w += p.w; } else out.push({ ...p });
    }
    return out;
  });
}

/** 幅 w（pt。余白を引いたあと）の箱に置く段落の行。top・base は箱の上からの位置（上下の寄せの前） */
export function layoutText(faces: Faces, text: Obj | undefined, w: number, cell = false): { lines: Line[]; height: number } {
  const lines: Line[] = [];
  let cy = 0;
  for (const p of paragraphs(text)) {
    const ps = p.ps;
    const sp = (ps.lineSpacing ?? 100) / 100;
    const indent = pt(ps.indentStart), first = pt(ps.indentFirstLine);
    const sz0 = p.runs.length ? Math.max(...p.runs.map((r) => size(r.st))) : size({});
    cy += pt(ps.spaceAbove);
    wrap(faces, p.runs, Math.max(w - indent, 1)).forEach((pieces, j) => {
      const lead = pieces.length ? pieces.reduce((a, q) => (size(q.st) > size(a.st) ? q : a)) : null;
      const big = lead ? size(lead.st) : sz0;
      const lh = big * LINE * sp;
      // ベースライン: 書体の ascent・descent の箱を字の大きさ × 1.2 に縮めて置き、字の大きさの 2% 上げる。行間で増えた分は行の下に足す（Google の large の画像で測った）
      const [asc, desc] = faces.vertical(lead?.family ?? family(p.runs[0]?.st ?? {}), lead?.weight ?? 400);
      lines.push({ pieces, w: pieces.reduce((a, q) => a + q.w, 0), big, top: cy, height: lh, base: cy + big * (LINE * asc / (asc + desc) - 0.02), indent: j === 0 && !p.bullet ? first : indent, first: j === 0, para: p });
      cy += lh;
    });
    cy += pt(ps.spaceBelow);
  }
  // 表のセルでは、Google は最後の行の行間で増えた分を高さに数えない（行の高さと上下の寄せ。文字の枠では数える）。Google の large の画像で測った
  const last = lines.at(-1);
  if (cell && last) {
    cy -= last.height - last.big * LINE;
    last.height = last.big * LINE;
  }
  return { lines, height: cy };
}
