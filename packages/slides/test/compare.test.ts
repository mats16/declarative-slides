// compare（#5）。保存した Google の画像（fixtures/compare）と手元の描画を、Google を呼ばずに比べる。
// 期待値（fixtures/compare/expected.json）は見本・ページ・大きさごとの違う画素の割合の上限と、形の差。描画を直して差が減ったら
// OD_UPDATE_COMPARE=1 bun test packages/slides/test/compare.test.ts で数を書き直す（notes は残る）。
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.ts";
import { imageResolver } from "../src/html.ts";
import { compare, googleReference, mismatch, readReference, structureDiff, TOLERANCE } from "../src/compare.ts";
import { setToken } from "../src/google/auth.ts";
import { net } from "../src/google/net.ts";
import { thumbs } from "../src/google/request.ts";
import { loadDeck, presentationOf } from "../src/engine.ts";
import { makeDeck } from "../src/deck.ts";
import { fetchFonts, imagePixels, pngToWebp, rasterize, type FontFile } from "../src/raster.ts";
import { toSvg, type Presentation } from "../src/svg.ts";

const ROOT = join(import.meta.dir, "..", "..", "..");
const EXPECTED = join(ROOT, "fixtures/compare/expected.json");
const SLACK = 0.002; // 書体の版の揺れ
const UPDATE = !!process.env.OD_UPDATE_COMPARE;

const box = (id: string, x: number, y: number, w = 100, h = 50, more: object = {}) => ({
  objectId: id, size: { width: { magnitude: w, unit: "PT" }, height: { magnitude: h, unit: "PT" } },
  transform: { scaleX: 1, scaleY: 1, translateX: x * 12700, translateY: y * 12700, unit: "EMU" }, shape: { shapeType: "RECTANGLE" }, ...more,
});

describe("形の差", () => {
  test("組んだ回の印と build が足す印を除いて要素を対応づけ、許容値を超えた位置の差だけを出す", () => {
    const local = { objectId: "r1_0001", pageElements: [box("r1_0002", 10, 10), box("r1_0003", 10, 100), box("r1_0004", 10, 200, 100, 50, { image: {}, shape: undefined })] };
    const google = { objectId: "r2_0001kab12h0f3", pageElements: [
      box("r2_0002", 11, 10), // 1 pt は許容値（2.4 pt）の中
      box("r2_0003", 10, 105),
      box("r2_0004i3c8e74ebbca6", 10, 200, 100, 50, { image: {}, shape: undefined }),
      { objectId: "r2_0001kab12h0f3_n", shape: { placeholder: { type: "SLIDE_NUMBER" } } },
    ] };
    expect(structureDiff(google, local, [960, 540])).toEqual([
      { cause: "google", kind: "moved", id: "#2", what: "RECTANGLE の y +5.0pt" },
      { cause: "google", kind: "google-only", id: "#slide_n", what: "Google だけにある placeholder SLIDE_NUMBER" },
    ]);
  });

  test("表の高さは行の高さの和で比べて engine の差にし、はみ出しは出力ごとに見る", () => {
    const table = (h: number) => ({ objectId: "r_0002", transform: { scaleX: 1, scaleY: 1, unit: "EMU" }, table: {
      tableColumns: [{ columnWidth: { magnitude: 200, unit: "PT" } }], tableRows: [{ rowHeight: { magnitude: h, unit: "PT" } }] } });
    const local = { objectId: "r_0001", pageElements: [table(30), box("r_0003", 900, 10)] };
    const google = { objectId: "r_0001", pageElements: [table(45), box("r_0003", 900, 10)] };
    expect(structureDiff(google, local, [960, 540]).map((f) => `${f.cause} ${f.kind} ${f.what}`)).toEqual([
      "engine moved table の h +15.0pt",
      "engine off-page RECTANGLE がページからはみ出す（Google・手元）",
    ]);
  });

  test("Google か手元だけにある要素も、それぞれはみ出しを見る", () => {
    const google = { pageElements: [box("g", -100, 0)] }, local = { pageElements: [box("l", 1000, 0)] };
    expect(structureDiff(google, local, [960, 540]).filter((f) => f.kind === "off-page").map((f) => f.what)).toEqual([
      "RECTANGLE がページからはみ出す（Google）", "RECTANGLE がページからはみ出す（手元）",
    ]);
  });

  test("前後のページで要素が増えても、残したページと後から採番するフッターは対応する", () => {
    const make = (counts: number[], run: string) => {
      const deck = makeDeck((d) => {
        for (const count of counts) {
          const sid = d.slide();
          for (let i = 0; i < count; i++) d._shape(sid, 1 + i, 1, 1, 1);
        }
      }, "採番の確認", { run });
      return presentationOf({ deck, requests: deck.reqs, pages: {}, theme: "navy" }) as Presentation;
    };
    const before = make([1, 1, 1], "old"), after = make([2, 1, 2], "new");
    expect(structureDiff(before.slides![1]!, after.slides![1]!, [960, 540])).toEqual([]);
  });

  test("グループ内の画像の採番も対応づけ、独自の ID は生成 ID と混ぜない", () => {
    const slide = (run: string, n: number) => ({ objectId: `${run}_${n}`, pageElements: [
      { objectId: `${run}_${n + 3}`, elementGroup: { children: [box(`${run}_${n + 1}iabcdef`, 10, 10, 100, 50, { shape: undefined, image: {} })] } },
      box("_0001", 1000, 100), box(`${run}_${n + 10}`, 10, 200),
    ] });
    expect(structureDiff(slide("old", 10), slide("new", 20), [960, 540])).toEqual([
      { cause: "engine", kind: "off-page", id: "_0001", what: "RECTANGLE がページからはみ出す（Google・手元）" },
    ]);
  });

  test("生成要素が欠けても採番の穴を残し、残った要素を別のものに対応づけない", () => {
    const slide = (run: string, base: number) => ({ objectId: `${run}_${base}`, pageElements: [
      box(`${run}_${base + 1}`, 10, 10), box(`${run}_${base + 2}`, 10, 100), box(`${run}_${base + 3}`, 10, 200),
    ] });
    for (const missing of [0, 1, 2]) {
      const local = slide("new", 20), google = slide("old", 10);
      google.pageElements.splice(missing, 1);
      expect(structureDiff(google, local, [960, 540])).toEqual([
        { cause: "google", kind: "local-only", id: `#${missing + 1}`, what: "手元だけにある RECTANGLE" },
      ]);
      expect(structureDiff(local, google, [960, 540])).toEqual([
        { cause: "google", kind: "google-only", id: `#${missing + 1}`, what: "Google だけにある RECTANGLE" },
      ]);
    }
    const local = slide("new", 20), google = slide("old", 10);
    google.pageElements.splice(1, 1);
    google.pageElements[1]!.transform.translateY += 10 * 12700;
    expect(structureDiff(google, local, [960, 540])).toEqual([
      { cause: "google", kind: "moved", id: "#3", what: "RECTANGLE の y +10.0pt" },
      { cause: "google", kind: "local-only", id: "#2", what: "手元だけにある RECTANGLE" },
    ]);
  });

  test("採番差が違う要素の形が重複していたら、対応を推測しない", () => {
    const google = { objectId: "old_0010", pageElements: [box("old_0100", 10, 10)] };
    const local = { objectId: "new_0020", pageElements: [box("new_0200", 10, 10), box("new_0201", 10, 10)] };
    expect(structureDiff(google, local, [960, 540]).map((f) => f.kind)).toEqual(["google-only", "local-only", "local-only"]);
  });
});

describe("保存した比較画像", () => {
  test("参照と同じフォルダに比較画像を書いても、参照を上書きせず次の入力にも混ぜない", async () => {
    const dir = mkdtempSync(join(tmpdir(), "od-same-dir-"));
    try {
      const p = { slides: [{ pageElements: [] }] }, original = await rasterize(toSvg(p, 0), { fonts: [], size: "small" });
      const file = join(dir, "p-01.webp");
      writeFileSync(file, original);
      for (let i = 0; i < 2; i++) {
        const ref = readReference(dir);
        expect(ref.images).toHaveLength(1);
        const [r] = await compare(p, ref, { fonts: [], out: dir });
        expect([r!.width, r!.height]).toEqual([200, 113]);
        expect(r!.image).toBe(join(dir, "compare-p-01.webp"));
        expect(readFileSync(file).equals(Buffer.from(original))).toBe(true);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test("指定ページが欠けたら止め、PNG と WebP があれば PNG を一度だけ読む", () => {
    const dir = mkdtempSync(join(tmpdir(), "od-ref-"));
    try {
      writeFileSync(join(dir, "p-01.png"), "PNG");
      writeFileSync(join(dir, "p-01.webp"), "WebP");
      expect(() => readReference(dir, [1, 2])).toThrow("ページ 2 の Google の画像がない");
      expect(readReference(dir).images.map((r) => [r.page, Buffer.from(r.data).toString()])).toEqual([[1, "PNG"]]);
      rmSync(join(dir, "p-01.png"));
      expect(Buffer.from(readReference(dir, [1]).images[0]!.data).toString()).toBe("WebP");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test("部分取得でもリビジョン・デッキ・大きさを混ぜず、変わらないページは再取得しない", async () => {
    const dir = mkdtempSync(join(tmpdir(), "od-cache-")), realNet = { ...net }, log = thumbs.log;
    let rev: string | undefined = "A", changed = false, viewerVersion: string | undefined = "1";
    const fetched: string[] = [];
    const text = (ref: Awaited<ReturnType<typeof googleReference>>) => ref.images.map((r) => Buffer.from(r.data).toString());
    try {
      setToken("test");
      thumbs.log = join(dir, "thumbs");
      net.fetch = async (url) => {
        if (url.startsWith("https://image.invalid/")) {
          fetched.push(url);
          return new Response(url.slice("https://image.invalid/".length));
        }
        if (url.includes("/thumbnail?")) {
          const page = /\/pages\/(p\d+)/.exec(url)![1]!;
          return Response.json({ contentUrl: `https://image.invalid/${rev}-${page}` });
        }
        if (url.endsWith("?fields=revisionId")) return Response.json({ revisionId: changed ? "edited" : rev });
        if (url.includes("fields=version&")) return Response.json({ version: changed ? "edited" : viewerVersion });
        return Response.json({ revisionId: rev, slides: [{ objectId: "p1" }, { objectId: "p2" }] });
      };
      expect(text(await googleReference("one", { out: dir }))).toEqual(["A-p1", "A-p2"]);
      expect(text(await googleReference("one", { out: dir }))).toEqual(["A-p1", "A-p2"]);
      expect(fetched).toHaveLength(2);
      rev = "B";
      expect(text(await googleReference("one", { out: dir, pages: [1] }))).toEqual(["B-p1"]);
      expect(existsSync(join(dir, "p-02.png"))).toBe(false);
      expect(text(await googleReference("one", { out: dir }))).toEqual(["B-p1", "B-p2"]);
      expect(fetched.slice(2)).toEqual(["https://image.invalid/B-p1", "https://image.invalid/B-p2"]);
      const before = fetched.length;
      await googleReference("two", { out: dir, pages: [1] });
      expect(existsSync(join(dir, "p-02.png"))).toBe(false);
      await googleReference("two", { out: dir, pages: [1], size: "small" });
      expect(fetched).toHaveLength(before + 2);
      changed = true;
      await expect(googleReference("two", { out: dir, pages: [2], size: "small" })).rejects.toThrow("画像を取る間に Google のデッキが変わった");
      expect(existsSync(join(dir, "p-02.png"))).toBe(false);
      changed = false;
      expect(text(await googleReference("two", { out: dir, pages: [2], size: "small" }))).toEqual(["B-p2"]);
      rev = undefined;
      await googleReference("viewer", { out: dir, pages: [1] });
      const viewerFetches = fetched.length;
      await googleReference("viewer", { out: dir, pages: [1] });
      expect(fetched).toHaveLength(viewerFetches);
      viewerVersion = "2";
      await googleReference("viewer", { out: dir, pages: [2] });
      expect(existsSync(join(dir, "p-01.png"))).toBe(false);
      // 版を読む 2 回の間に編集されたら、キャッシュを書き換えない
      const realFetch = net.fetch;
      let versions = 0;
      net.fetch = async (url, init) => {
        if (url.includes("fields=version&") && ++versions === 2) changed = true;
        return realFetch(url, init);
      };
      await expect(googleReference("viewer", { out: dir, pages: [1] })).rejects.toThrow("画像を取る間に Google のデッキが変わった");
      expect(existsSync(join(dir, "p-01.png"))).toBe(false);
      changed = false;
      viewerVersion = undefined;
      await expect(googleReference("viewer", { out: dir, pages: [1] })).rejects.toThrow("Google のデッキの版を確認できない");
    } finally {
      Object.assign(net, realNet);
      thumbs.log = log;
      setToken(null);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("画素の差", () => {
  const img = (w: number, h: number, dark: (x: number, y: number) => boolean) => {
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba.set(dark(x, y) ? [0, 0, 0, 255] : [255, 255, 255, 255], (y * w + x) * 4);
    return { width: w, height: h, rgba };
  };
  test("許容値の距離のずれは数えず、それより大きいずれは数える", () => {
    const a = img(20, 10, (x) => x >= 5 && x < 10), near = img(20, 10, (x) => x >= 6 && x < 11), far = img(20, 10, (x) => x >= 9 && x < 14);
    expect(mismatch(a, near, 1, 1).reduce((s, v) => s + v, 0)).toBe(0);
    expect(mismatch(a, far, 1, 1).reduce((s, v) => s + v, 0)).toBe(80); // 列 5〜7 と 11〜13 の 8 列
  });
  test("保存した WebP も拡大縮小せずに読み、PNG とほぼ同じ画素になる", async () => {
    const png = new Uint8Array(readFileSync(join(ROOT, "fixtures/compare/parity/medium/p-03.png")));
    const [a, b] = await Promise.all([imagePixels(png), pngToWebp(png).then((w) => imagePixels(w.data))]);
    expect([b.width, b.height]).toEqual([800, 450]);
    expect(mismatch(a, b, 1, 1).reduce((s, v) => s + v, 0) / (800 * 450)).toBeLessThan(0.005); // 品質 80 の揺れ
  });
  test("保存した画像がないフォルダは止める", () => {
    expect(() => readReference(mkdtempSync(join(tmpdir(), "od-ref-")))).toThrow("Google の画像（p-NN.png か p-NN.webp）がない");
  });
});

// 書体を取れないとき（ネットがない）は、描くテストを飛ばす
let fonts: FontFile[] = [];
try {
  fonts = await fetchFonts(join(ROOT, "tmp/fonts"), ["Noto Sans JP", "Noto Sans Mono", "Cascadia Mono"]);
} catch (e) {
  console.warn(`compare の描くテストを飛ばす: ${(e as Error).message}`);
}
// notes の cause: svg は手元の SVG、google は Google の挙動への合わせ込み、engine は共通の engine
type Page = { small: number; medium: number; large: number; structure: string[]; notes?: { cause: string; note: string }[] };
const expected: { tolerance: number; [deck: string]: unknown } = JSON.parse(readFileSync(EXPECTED, "utf8"));
// 見本の名前 → 組む deck.json と、テーマ・テンプレート（fixtures/compare/<名前> に Google の画像）
const TPL = join(ROOT, "fixtures/compare/parity-template/tpl");
const SOURCES: Record<string, [string, object]> = {
  parity: ["parity/deck.json", {}],
  samples: ["samples/deck.json", {}],
  "parity-white": ["parity/deck_themes.json", { theme: "white" }],
  "parity-blue": ["parity/deck_themes.json", { theme: "blue" }],
  "parity-template": ["parity/deck_template.json", { template: TPL, themeFiles: [join(TPL, "white.json")] }],
  "parity-layouts": ["parity/deck_layouts.json", { themeFiles: [join(ROOT, "fixtures/parity/themes/layouts.json")] }], // 版面・装飾の画像（docs/slides-layouts.md）
};
const decks: Record<string, Presentation & { images: string[] }> = {};
const load = async (name: string) => {
  if (!decks[name]) {
    const [file, more] = SOURCES[name]!;
    const l = await loadDeck(join(ROOT, "fixtures", file), { copyright: "© Example", company: "Example", assetsDirs: [join(ROOT, "fixtures/assets")], ...more });
    const p = presentationOf(l) as Presentation;
    decks[name] = Object.assign(p, { images: l.deck.images });
  }
  return decks[name]!;
};

describe.skipIf(!fonts.length)("compare のテーマ", () => {
  test("live は build と同じく対象のテーマを継承し、保存画像は Google を呼ばずに使える", async () => {
    const dir = mkdtempSync(join(tmpdir(), "od-compare-theme-")), realNet = { ...net }, log = thumbs.log, print = console.log;
    const file = join(dir, "deck.json"), lines: string[] = [];
    const flags = ["--copyright", "© Example", "--company", "Example", "--fonts", join(ROOT, "tmp/fonts"), "--size", "small"];
    try {
      setToken("test");
      thumbs.log = join(dir, "thumbs");
      console.log = (s: string) => { lines.push(s); };
      writeFileSync(join(dir, "cover.json"), readFileSync(join(ROOT, "fixtures/samples/cover.json")));
      for (const [theme, marker, source] of [["white", "white"], ["blue", "blue"], ["navy", "navy"], ["white", undefined, "white"], ["navy"]]) {
        writeFileSync(file, JSON.stringify({ apiVersion: "slides/v1", kind: "deck", name: "テーマの確認", theme: source, pages: ["cover.json"] }));
        const l = await loadDeck(file, { copyright: "© Example", company: "Example", theme });
        const p = presentationOf(l) as Presentation;
        const data = await rasterize(toSvg(p, 0), { fonts, size: "small" });
        const google = { ...p, revisionId: "A", masters: marker ? [{ pageElements: [{ description: `ai-deck-factory theme=${marker}` }] }] : [] };
        net.fetch = async (url, init) => {
          expect(init.method ?? "GET").toBe("GET");
          if (url === "https://image.invalid/cover") return new Response(data.slice().buffer);
          if (url.includes("/thumbnail?")) return Response.json({ contentUrl: "https://image.invalid/cover" });
          return Response.json(google);
        };
        const out = join(dir, `${theme}-${marker ?? "unmarked"}`);
        await main(["compare", file, "--presentation", theme!, "--out", out, ...flags]);
        const [report] = JSON.parse(lines.at(-1)!);
        expect(report.pixels.local).toBeLessThan(0.01);
        if (marker === "white") {
          const explicit = join(dir, "explicit.json");
          writeFileSync(explicit, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), theme: "navy" }));
          await expect(main(["compare", explicit, "--presentation", theme!, "--out", out, ...flags])).rejects.toThrow("deck.json の theme は navy だが、デッキのテーマは white");
        }
        if (theme === "navy") {
          net.fetch = async () => { throw new Error("保存画像の比較は Google を呼ばない"); };
          await main(["compare", file, "--google", join(out, "google/small"), "--out", join(dir, "offline"), ...flags]);
          expect(JSON.parse(lines.at(-1)!)[0].pixels.local).toBeLessThan(0.01);
        }
      }
    } finally {
      Object.assign(net, realNet);
      thumbs.log = log;
      console.log = print;
      setToken(null);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!fonts.length)("全見本を保存した Google の画像と比べる", () => {
  test("期待値は既定の許容値で測った", () => expect(expected.tolerance).toBe(TOLERANCE));
  // large は Google の縮小のシャープ化が入らず、描画の差を見る基準（docs/compare.md）
  for (const name of Object.keys(SOURCES)) for (const size of ["small", "medium", "large"] as const) {
    test(`${name} の ${size}: ページごとの差が期待値を超えない`, async () => {
      const p = await load(name), dir = join(ROOT, "fixtures/compare", name);
      const ref = { ...readReference(join(dir, size)), presentation: readReference(join(dir, "medium")).presentation };
      const got = await compare(p, ref, { fonts, resolveImage: await imageResolver(p, p.images) });
      const want = ((expected[name] ??= {}) as Record<string, Page>);
      for (const r of got) {
        const w = (want[r.page] ??= { small: 1, medium: 1, large: 1, structure: [] });
        const structure = r.structure.map((f) => `${f.cause} ${f.kind} ${f.what}`);
        if (UPDATE) Object.assign(w, { [size]: r.pixels.local, structure });
        expect({ page: r.page, structure }).toEqual({ page: r.page, structure: w.structure });
        expect({ page: r.page, local: r.pixels.local, within: r.pixels.local <= w[size] + SLACK }).toEqual({ page: r.page, local: r.pixels.local, within: true });
      }
      expect(Object.keys(want).map(Number)).toEqual(got.map((r) => r.page));
      if (UPDATE) writeFileSync(EXPECTED, `${JSON.stringify(expected, null, 1)}\n`);
    }, 300_000);
  }
});

const CHROME = process.env.OD_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
describe.skipIf(!existsSync(CHROME))("書体に依存しないブラウザーの画素", () => {
  test("半分だけ黒いページを同じ大きさ・画素で撮る", async () => {
    const p = { slides: [{ pageElements: [box("half", 0, 0, 480, 540, { shape: { shapeType: "RECTANGLE", shapeProperties: {
      shapeBackgroundFill: { solidFill: { color: { rgbColor: { red: 0, green: 0, blue: 0 } } } }, outline: { propertyState: "NOT_RENDERED" },
    } } })] }] };
    const data = await rasterize(toSvg(p, 0), { fonts: [], size: "medium" });
    const [r] = await compare(p, { images: [{ page: 1, data }] }, { fonts: [], browser: CHROME });
    expect([r!.width, r!.height]).toEqual([800, 450]);
    expect(r!.pixels).toEqual({ local: 0, browser: 0 });
  }, 120_000);
});

describe.skipIf(!fonts.length || !existsSync(CHROME))("headless ブラウザー", () => {
  test("同じ SVG を Google の画像の大きさで撮り、並べた画像に足す", async () => {
    const p = await load("parity"), out = mkdtempSync(join(tmpdir(), "od-cmp-"));
    const [r] = await compare(p, readReference(join(ROOT, "fixtures/compare/parity/medium"), [8]), { fonts, resolveImage: await imageResolver(p, p.images), browser: CHROME, out });
    expect(r!.pixels.browser!).toBeGreaterThanOrEqual(0);
    expect(r!.pixels.browser!).toBeLessThanOrEqual(1);
    expect(Math.abs(r!.drift!.pt)).toBeLessThan(0.5); // engine も kern を数える
    const shot = await imagePixels(new Uint8Array(readFileSync(r!.image!)));
    expect([shot.width, shot.height]).toEqual([800 * 4 + 8 * 3, 450]); // Google・手元・ブラウザー・差
  }, 120_000);
  test("ブラウザーは続く約物（「）、」）を詰めず、engine の行の幅と同じ", async () => {
    const text = { textElements: [{ paragraphMarker: { style: {} } }, { textRun: { content: "（見込み）、（実績）。「計画」・（目標）", style: { fontSize: { magnitude: 20, unit: "PT" } } } }] };
    const p = { slides: [{ pageElements: [box("t", 20, 20, 900, 60, { shape: { shapeType: "TEXT_BOX", text } })] }] };
    const data = await rasterize(toSvg(p, 0), { fonts, size: "small" });
    const [r] = await compare(p, { images: [{ page: 1, data }] }, { fonts, browser: CHROME });
    expect(Math.abs(r!.drift!.pt)).toBeLessThan(0.5); // 詰めると 10 pt（約物 1 つで字の半分）ずれる
  }, 120_000);
});
