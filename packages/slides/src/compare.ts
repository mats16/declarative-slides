// 手元の描画と Google の画像を比べる（#5）。Google の画像の幅・高さのまま手元を描き、拡大縮小しないで画素を比べる。
// 形（要素の位置と大きさ）は presentations.get と手元の JSON を pt で比べる。許容値はどちらもページの幅・高さに対する割合。
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { OdError } from "@od/core/errors";
import { checkFonts, fontMetrics, imagePixels, pixelsToWebp, rasterPixels, sizeSvg, type FontFile, type Pixels, type Size } from "./raster.ts";
import { ap, mat, mul, pt, toSvg, type M, type Presentation, type ResolveImage } from "./svg.ts";
import { DRIVE, request, SLIDES } from "./google/request.ts";
import { thumbnails, type Thumb } from "./google/thumbs.ts";

// biome-ignore lint: presentations.get の JSON は形がゆるい
type Obj = Record<string, any>;
export type Reference = {
  /** Google の画像（PNG か WebP）。page は 1 から */
  images: { page: number; data: Uint8Array }[];
  /** Google の presentations.get（pageSize と slides）。なければ形を比べない */
  presentation?: Presentation;
};
/** 形の差。cause は直す場所: google は Google の挙動への合わせ込み、engine は共通の engine（行・表の高さの見積もり、はみ出し） */
export type Finding = { cause: "google" | "engine"; kind: "google-only" | "local-only" | "moved" | "off-page"; id: string; what: string };
export type PageReport = {
  page: number;
  width: number;
  height: number;
  /** 違う画素の割合（許容値の距離の中に同じ色がない画素）。local は手元の SVG、browser は headless ブラウザーが描いた同じ SVG */
  pixels: { local: number; browser?: number };
  structure: Finding[];
  /** ブラウザーが描いた行の幅と、engine が決めた行の幅の差がいちばん大きい行（pt）。browser を渡したとき */
  drift?: { pt: number; text: string };
  /** 並べた画像（Google・手元・ブラウザー・差）。out を渡したとき */
  image?: string;
};

export const TOLERANCE = 0.0025; // ページの幅・高さの 0.25%（960 pt で 2.4 pt、medium の 800 px で 2 px）
const CLOSE = 24; // 色の差がどれも 24 以下なら同じ色（JPEG の揺れと縁のぼかし）

// 形を比べるのに要るものだけ（画像は contentUrl を消して、画像だと分かる空の image を残す）
const EL = "objectId,size,transform,table(tableRows(rowHeight,tableRowProperties),tableColumns),shape(shapeType,placeholder),line(lineCategory),image(contentUrl)";
// shortcut: 入れ子のグループは 4 段まで読む（それより深いと手元だけにある要素になる）。深いグループを組むようになったら段を足す
const REF_FIELDS = `pageSize,slides(objectId,pageElements(${[1, 2, 3, 4].reduce((f) => `${EL},elementGroup(children(${f}))`, EL)}))`;
const pad = (n: number, total: number) => String(n).padStart(String(Math.max(total, 10)).length, "0");

/** Google のデッキの画像（PNG のまま）と presentations.get を取る。out を渡すと p-NN.png と presentation.json に書き、あとで readReference で読める。
 * out に同じリビジョン・同じ大きさで取った画像があれば、画像を取り直さない（手元の SVG を直して比べ直すあいだ、Google のデッキは変わらない） */
// shortcut: 同じ保存先への同時取得は扱わない。並行して取得する用途ができたら保存先単位で排他する
export async function googleReference(pid: string, o: { size?: Size; pages?: number[]; out?: string } = {}): Promise<Reference> {
  const size = o.size ?? "medium";
  const url = `${SLIDES}/${pid}?fields=presentationId,revisionId,${REF_FIELDS}`;
  let p = await request("GET", url);
  const version = async (): Promise<string> => {
    const v = (await request("GET", `${DRIVE}/files/${pid}?fields=version&supportsAllDrives=true`)).version;
    if (!v) throw new OdError("Google のデッキの版を確認できないため、画像を保存せずに止めた");
    return v;
  };
  // 閲覧者には Slides の revisionId が返らないので、Drive の版で形と画像を挟む
  const driveVersion = p.revisionId ? undefined : await version();
  if (driveVersion) p = await request("GET", url);
  const walk = (v: unknown): void => { // 画像の一時 URL は 30 分で切れ、知っていれば誰でも開ける（残さない）
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (k === "contentUrl" ? delete (v as Obj)[k] : walk(x));
  };
  walk(p);
  p.presentationId = pid;
  p.thumbnailSize = size;
  p.referenceVersion = driveVersion;
  const n = p.slides?.length ?? 0, file = (page: number) => join(o.out!, `p-${pad(page, n)}.png`);
  const pages = o.pages ?? Array.from({ length: n }, (_, i) => i + 1);
  const bad = pages.filter((page) => !Number.isInteger(page) || page < 1 || page > n);
  if (bad.length) throw new OdError(`ページ ${bad.join(", ")} はない（${n} ページ）`);
  let same = false;
  if (o.out !== undefined && existsSync(join(o.out, "presentation.json"))) {
    const old = JSON.parse(readFileSync(join(o.out, "presentation.json"), "utf8"));
    const unchanged = driveVersion ? old.referenceVersion === driveVersion : !!p.revisionId && old.revisionId === p.revisionId;
    same = unchanged && old.presentationId === pid && old.thumbnailSize === size;
    if (same && pages.every((g) => existsSync(file(g)))) return readReference(o.out, pages);
  }
  const missing = same ? pages.filter((page) => !existsSync(file(page))) : pages;
  const got = (await thumbnails(pid, { size, pages: missing, lossless: true })) as Thumb[];
  const downloaded = new Map(got.map((t) => [t.page, new Uint8Array(Buffer.from(t.data, "base64"))]));
  const images = pages.map((page) => ({ page, data: downloaded.get(page) ?? new Uint8Array(readFileSync(file(page))) }));
  const after = driveVersion ? await version() : (await request("GET", `${SLIDES}/${pid}?fields=revisionId`)).revisionId;
  if ((driveVersion ?? p.revisionId) !== after) throw new OdError("画像を取る間に Google のデッキが変わったため、保存せずに止めた。もう一度比べる");
  if (o.out !== undefined) {
    mkdirSync(o.out, { recursive: true });
    // 書きかけを有効なキャッシュにせず、別のリビジョンの未取得ページを残さない
    rmSync(join(o.out, "presentation.json"), { force: true });
    if (!same) for (const f of readdirSync(o.out)) if (/^p-\d+\.(png|webp)$/.test(f)) rmSync(join(o.out, f));
    for (const g of images) writeFileSync(file(g.page), g.data);
    writeFileSync(join(o.out, "presentation.json"), JSON.stringify(p));
  }
  return { images, presentation: p };
}

/** 保存した Google の画像（p-NN.png・p-NN.webp。thumbnails --out の形）と、あれば presentation.json を読む。Google を呼ばない */
export function readReference(dir: string, pages?: number[]): Reference {
  const files = new Map<number, string>();
  for (const f of readdirSync(dir)) {
    const m = /^p-(\d+)\.(png|webp)$/.exec(f);
    if (m && (!pages || pages.includes(Number(m[1])))) {
      const page = Number(m[1]);
      if (!files.has(page) || m[2] === "png") files.set(page, f);
    }
  }
  const missing = pages?.filter((page) => !files.has(page)) ?? [];
  if (missing.length) throw new OdError(`${dir} にページ ${missing.join(", ")} の Google の画像がない`);
  const images = [...files].sort(([a], [b]) => a - b).map(([page, f]) => ({ page, data: new Uint8Array(readFileSync(join(dir, f))) }));
  if (!images.length) throw new OdError(`${dir} に Google の画像（p-NN.png か p-NN.webp）がない`);
  const f = join(dir, "presentation.json");
  return { images, presentation: existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : undefined };
}

// ---- 形 ----
type Box = { x: number; y: number; w: number; h: number; kind: string; e: Obj };

/** ページの要素の外接矩形（pt）。生成した ID はページの ID からの採番差を残す */
function boxes(slide: Obj): Map<string, Box> {
  const sid: string = slide.objectId ?? "", pageId = /^(.*)_(\d+)(?:k[0-9a-z]*)?(?:h[0-9a-f]+)?$/.exec(sid), run = pageId?.[1];
  const out = new Map<string, Box>();
  const walk = (e: Obj, parent: M) => {
    const m = mul(parent, mat(e.transform ?? (e.elementGroup ? undefined : { scaleX: 1, scaleY: 1 })));
    if (e.elementGroup) return (e.elementGroup.children ?? []).forEach((c: Obj) => walk(c, m));
    let w = pt(e.size?.width), h = pt(e.size?.height);
    if (e.table) { // 表の大きさは列の幅と行の高さ（Google は字に合わせて伸ばした高さを返す）
      w = (e.table.tableColumns ?? []).reduce((s: number, c: Obj) => s + pt(c.columnWidth), 0);
      h = (e.table.tableRows ?? []).reduce((s: number, r: Obj) => s + pt(r.rowHeight ?? r.tableRowProperties?.minRowHeight), 0);
    }
    const xs: number[] = [], ys: number[] = [];
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]] as const) {
      const [px, py] = ap(m, x, y);
      xs.push(px);
      ys.push(py);
    }
    const x = Math.min(...xs), y = Math.min(...ys);
    const kind = e.table ? "table" : e.line ? "line" : e.image ? "image" : e.shape?.placeholder ? `placeholder ${e.shape.placeholder.type}` : e.shape ? e.shape.shapeType : "element";
    out.set(e.objectId ?? "", { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, kind, e });
  };
  for (const e of slide.pageElements ?? []) walk(e, [1, 0, 0, 1, 0, 0]);
  if (!run) return out;
  const sequence = (id: string) => {
    if (!id.startsWith(`${run}_`)) return null;
    const m = /^(\d+)(?:i[0-9a-f]+)?$/.exec(id.slice(run.length + 1));
    return m ? Number(m[1]) : null;
  };
  return new Map([...out].map(([id, box]) => {
    const n = sequence(id);
    return [id === `${sid}_n` ? "#slide_n" : n === null ? id : `#${n - Number(pageId![2])}`, box];
  }));
}

const f1 = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;

/** Google と手元の 1 ページの形の差。tol はページの幅・高さに対する割合 */
export function structureDiff(google: Obj, local: Obj, page: [number, number], tol = TOLERANCE): Finding[] {
  const [W, H] = page, tx = W * tol, ty = H * tol;
  const g = boxes(google), l = boxes(local), out: Finding[] = [];
  // フッターなど後から採番する要素は、一意に同じ形だと分かるものだけ対応づける
  const unmatched = (a: Map<string, Box>, b: Map<string, Box>) => [...a].filter(([id]) => /^#\d+$/.test(id) && !b.has(id));
  const gu = unmatched(g, l), lu = unmatched(l, g);
  const same = (a: Box, b: Box) => a.kind === b.kind && Math.abs(a.x - b.x) <= tx && Math.abs(a.y - b.y) <= ty && Math.abs(a.w - b.w) <= tx && Math.abs(a.h - b.h) <= ty;
  for (const [id, b] of gu) {
    const matches = lu.filter(([, a]) => same(a, b));
    if (matches.length !== 1 || gu.filter(([, c]) => same(c, matches[0]![1])).length !== 1) continue;
    const [localId, a] = matches[0]!;
    l.delete(localId);
    l.set(id, a);
  }
  const off = (b: Box) => b.x < -tx || b.y < -ty || b.x + b.w > W + tx || b.y + b.h > H + ty;
  for (const [id, b] of g) {
    const a = l.get(id);
    if (!a) {
      // ページ番号の枠など、レイアウトから受け継ぐ枠は Google だけが作る（local.ts は作らない）
      out.push({ cause: "google", kind: "google-only", id, what: `Google だけにある ${b.kind}` });
      continue;
    }
    const d = [b.x - a.x, b.y - a.y, b.w - a.w, b.h - a.h];
    if (Math.abs(d[0]!) > tx || Math.abs(d[2]!) > tx || Math.abs(d[1]!) > ty || Math.abs(d[3]!) > ty) {
      const what = ["x", "y", "w", "h"].flatMap((k, i) => (Math.abs(d[i]!) > (i % 2 ? ty : tx) ? [`${k} ${f1(d[i]!)}pt`] : [])).join("、");
      // 表の高さは engine の行の見積もり、線は Google が接続先に合わせて引き直す位置
      out.push({ cause: b.kind === "table" ? "engine" : "google", kind: "moved", id, what: `${b.kind} の ${what}` });
    }
  }
  for (const [id, a] of l) if (!g.has(id)) out.push({ cause: "google", kind: "local-only", id, what: `手元だけにある ${a.kind}` });
  // 両方が同じように崩れても差には出ないので、はみ出しは出力ごとに見る
  for (const id of new Set([...g.keys(), ...l.keys()])) {
    const b = g.get(id), a = l.get(id), where = [b && off(b) && "Google", a && off(a) && "手元"].filter(Boolean);
    if (where.length) out.push({ cause: "engine", kind: "off-page", id, what: `${(b ?? a)!.kind} がページからはみ出す（${where.join("・")}）` });
  }
  return out;
}

// ---- 画素 ----
const close = (p: Uint8Array, i: number, q: Uint8Array, j: number) =>
  Math.abs(p[i]! - q[j]!) <= CLOSE && Math.abs(p[i + 1]! - q[j + 1]!) <= CLOSE && Math.abs(p[i + 2]! - q[j + 2]!) <= CLOSE;

/** a と b の違う画素の印。どちらの画素も、相手の rx × ry の近さに同じ色があれば同じとみなす（縁の 1 画素のずれを数えない） */
export function mismatch(a: Pixels, b: Pixels, rx: number, ry: number): Uint8Array {
  const { width: w, height: h } = a, A = a.rgba, B = b.rgba, mask = new Uint8Array(w * h);
  const near = (P: Uint8Array, Q: Uint8Array, x: number, y: number) => {
    for (let yy = Math.max(0, y - ry); yy <= Math.min(h - 1, y + ry); yy++)
      for (let xx = Math.max(0, x - rx); xx <= Math.min(w - 1, x + rx); xx++) if (close(P, (y * w + x) * 4, Q, (yy * w + xx) * 4)) return true;
    return false;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!close(A, i, B, i) && (!near(A, B, x, y) || !near(B, A, x, y))) mask[y * w + x] = 1;
    }
  return mask;
}

const ratio = (m: Uint8Array) => Math.round((m.reduce((s, v) => s + v, 0) / m.length) * 1e4) / 1e4;

/** Google・手元・ブラウザー・差（Google を薄くして、違う画素を赤）を横に並べる */
function sideBySide(g: Pixels, shots: Pixels[], mask: Uint8Array): Pixels {
  const { width: w, height: h } = g, GAP = 8, n = shots.length + 2, W = w * n + GAP * (n - 1);
  const rgba = new Uint8Array(W * h * 4).fill(128);
  const diff = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const l = (g.rgba[i * 4]! * 0.3 + g.rgba[i * 4 + 1]! * 0.59 + g.rgba[i * 4 + 2]! * 0.11) / 3 + 170;
    diff.set(mask[i] ? [230, 0, 0, 255] : [l, l, l, 255], i * 4);
  }
  [g.rgba, ...shots.map((s) => s.rgba), diff].forEach((px, k) => {
    for (let y = 0; y < h; y++) rgba.set(px.subarray(y * w * 4, (y + 1) * w * 4), (y * W + k * (w + GAP)) * 4);
  });
  return { width: W, height: h, rgba };
}

/** headless の Chrome で、SVG を w × h のページとして撮る。書体は data: の URL で読ませる（file:// の書体は Chrome が止める） */
async function browserPixels(chrome: string, dir: string, svg: string, [w, h]: [number, number]): Promise<Pixels> {
  const html = join(dir, "page.html"), png = join(dir, "page.png");
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fonts.css"><style>html,body{margin:0;overflow:hidden}svg{display:block;text-spacing-trim:space-all}</style>${sizeSvg(svg, [w, h])}`);
  rmSync(png, { force: true });
  await promisify(execFile)(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", `--user-data-dir=${join(dir, "profile")}`,
    "--force-device-scale-factor=1", "--virtual-time-budget=5000", `--window-size=${w},${h}`, `--screenshot=${png}`, pathToFileURL(html).href], { timeout: 60_000 });
  const p = await imagePixels(new Uint8Array(readFileSync(png)));
  if (p.width !== w || p.height !== h) throw new OdError(`ブラウザーの画像の大きさが違う（${p.width}×${p.height}、${w}×${h} のはず）`);
  return p;
}

/** headless の Chrome で SVG の行（data-od-w のある text）の幅を測り、engine の幅との差がいちばん大きい行を返す */
async function browserDrift(chrome: string, dir: string, svg: string): Promise<{ pt: number; text: string }> {
  const html = join(dir, "drift.html");
  const js = `document.fonts.ready.then(()=>{const r=[...document.querySelectorAll("text[data-od-w]")].map(t=>[t.textContent,t.getComputedTextLength()-Number(t.dataset.odW)]);const p=document.createElement("pre");p.id="od-drift";p.textContent=JSON.stringify(r);document.body.append(p)})`;
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fonts.css"><style>svg{text-spacing-trim:space-all}</style>${svg}<script>${js}</script>`);
  const { stdout } = await promisify(execFile)(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${join(dir, "profile")}`, "--virtual-time-budget=5000", "--dump-dom", pathToFileURL(html).href], { timeout: 60_000, maxBuffer: 64 << 20 });
  const m = /<pre id="od-drift">([^<]*)<\/pre>/.exec(stdout);
  if (!m) throw new OdError("ブラウザーで行の幅を測れなかった");
  const rows: [string, number][] = JSON.parse(m[1]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, "\u00a0").replace(/&amp;/g, "&"));
  const [text, d] = rows.reduce((a, r) => (Math.abs(r[1]) > Math.abs(a[1]) ? r : a), ["", 0] as [string, number]);
  return { pt: Math.round(d * 100) / 100, text };
}

/** deck（presentationOf の手元の JSON）を ref の Google の画像と比べる。画像ごとにその幅・高さで手元を描く。
 * browser に Chrome のパスを渡すと、同じ SVG をブラウザーでも描いて比べる。out を渡すと、並べた画像（compare-p-NN.webp）を書く */
export async function compare(deck: Presentation, ref: Reference, o: { fonts: FontFile[]; resolveImage?: ResolveImage; tolerance?: number; browser?: string; out?: string; warnings?: string[] }): Promise<PageReport[]> {
  const n = deck.slides?.length ?? 0, tol = o.tolerance ?? TOLERANCE;
  const bad = ref.images.filter((r) => !Number.isInteger(r.page) || r.page < 1 || r.page > n);
  if (bad.length) throw new OdError(`ページ ${bad.map((r) => r.page).join(", ")} は手元のデッキにない（${n} ページ）`);
  const gs = ref.presentation?.slides;
  if (gs && gs.length !== n) throw new OdError(`ページの数が違う（Google ${gs.length}、手元 ${n}）。同じ deck.json で組んだデッキと比べる`);
  const svgs = ref.images.map((r) => {
    const fonts = new Set<string>();
    const svg = toSvg(deck, r.page - 1, { resolveImage: o.resolveImage, warnings: o.warnings, fonts, metrics: fontMetrics(o.fonts) });
    checkFonts(fonts, o.fonts); // 描く前に、すべてのページの書体を見る
    return svg;
  });
  const page: [number, number] = [pt(ref.presentation?.pageSize?.width) || 960, pt(ref.presentation?.pageSize?.height) || 540];
  const dir = o.browser ? mkdtempSync(join(tmpdir(), "od-compare-")) : "";
  if (o.browser) writeFileSync(join(dir, "fonts.css"), o.fonts.map((f) => `@font-face{font-family:'${f.family.replace(/['\\]/g, "")}';font-weight:${f.weight};src:url(data:font/ttf;base64,${Buffer.from(f.data).toString("base64")})}`).join(""));
  if (o.out !== undefined) mkdirSync(o.out, { recursive: true });
  try {
    const out: PageReport[] = [];
    for (const [k, r] of ref.images.entries()) {
      const g = await imagePixels(r.data), size: [number, number] = [g.width, g.height];
      const rx = Math.ceil(g.width * tol), ry = Math.ceil(g.height * tol);
      const local = await rasterPixels(svgs[k]!, { size, fonts: o.fonts });
      const mask = mismatch(g, local, rx, ry);
      const shots = [local];
      const rep: PageReport = { page: r.page, width: g.width, height: g.height, pixels: { local: ratio(mask) },
        structure: gs ? structureDiff(gs[r.page - 1]!, deck.slides![r.page - 1]!, page, tol) : [] };
      if (o.browser) {
        const b = await browserPixels(o.browser, dir, svgs[k]!, size);
        rep.pixels.browser = ratio(mismatch(g, b, rx, ry));
        rep.drift = await browserDrift(o.browser, dir, svgs[k]!);
        shots.push(b);
      }
      if (o.out !== undefined) {
        rep.image = join(o.out, `compare-p-${pad(r.page, n)}.webp`);
        writeFileSync(rep.image, await pixelsToWebp(sideBySide(g, shots, mask)));
      }
      out.push(rep);
    }
    return out;
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}
