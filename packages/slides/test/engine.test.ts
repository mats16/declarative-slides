// deck.json から組む要求まで（ページを解く → Deck → resolved）を通して、期待値（fixtures/slides）と比べる。文節も JS の BudouX で分ける。
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { segment } from "@od/core/budoux";
import { state } from "@od/core/text";
import { loadDeck } from "../src/engine.ts";
import { specimen, theme } from "../src/template.ts";
import { useBrand } from "../src/theme.ts";

const root = join(import.meta.dir, "../../..");
const read = (theme: string, f: string) => JSON.parse(readFileSync(join(root, "fixtures/slides", theme, f), "utf8"));

for (const theme of ["navy", "white", "blue"])
  test(`deck.json → requests（${theme}）`, async () => {
    state.phrases.clear();
    const l = await loadDeck(join(root, "fixtures/samples/deck.json"), { copyright: "© Example", company: "Example", theme, run: "r0", assetsDirs: [join(root, "fixtures/assets")] });
    expect(l.requests).toEqual(read(theme, "requests.json"));
    const meta = read(theme, "meta.json");
    expect({ slides: l.deck.slides, notes: l.deck.notes, warnings: l.deck.warnings }).toEqual({ slides: meta.slides, notes: meta.notes, warnings: meta.warnings });
  });


test("並行 loadDeck の著作権とテーマは呼び出しごとに保つ", async () => {
  state.phrases.clear();
  const file = join(root, "fixtures/samples/cover.json");
  const a = { copyright: "Copyright First", company: "First Company", theme: "navy", run: "a" };
  const b = { copyright: "Copyright Second", company: "Second Company", theme: "white", run: "b" };
  const [first, second] = await Promise.all([loadDeck(file, a), loadDeck(file, b)]);
  const one = JSON.stringify(first.requests), two = JSON.stringify(second.requests);
  expect(one).toContain(a.copyright); expect(one).not.toContain(b.copyright);
  expect(two).toContain(b.copyright); expect(two).not.toContain(a.copyright);
  expect(first.theme).toBe("navy"); expect(second.theme).toBe("white");
  await expect(loadDeck("missing-file.json", a)).rejects.toThrow();
  expect((await loadDeck(file, b)).theme).toBe("white");
});

test("組んでいる途中のコールバックから組むと理由を返し、外側の設定を変えない", async () => {
  const cover = join(root, "fixtures/samples/cover.json");
  const inner = { copyright: "© Inner", company: "Inner", theme: "white", run: "i" };
  const outer = async (seg: typeof segment) => {
    state.phrases.clear(); useBrand("© Outer", "Outer");
    return JSON.stringify((await specimen("navy", theme("navy"), [], { run: "r0", today: "2026-01-01", segment: seg })).reqs);
  };
  const base = await outer(segment);
  let err: unknown;
  const got = await outer(async (t) => { await loadDeck(cover, inner).catch((e) => { err = e; }); return segment(t); });
  expect(String(err)).toContain("組んでいる途中のコールバック");
  expect(got).toBe(base);
  expect(got).toContain("© Outer"); expect(got).not.toContain("© Inner");
});

test("組み終わったあとに動くコールバックは、ほかの呼び出しと順に組む", async () => {
  const cover = join(root, "fixtures/samples/cover.json");
  const inner = { copyright: "© Late", company: "Late", theme: "white", run: "l" };
  const other = { copyright: "© Other", company: "Other", theme: "navy", run: "o" };
  let done!: () => void, late!: Promise<Awaited<ReturnType<typeof loadDeck>>>;
  const parent = new Promise<void>((r) => { done = r; });
  state.phrases.clear(); useBrand("© Outer", "Outer");
  await specimen("navy", theme("navy"), [], { segment: async (t) => { late = parent.then(() => loadDeck(cover, inner)); return segment(t); } });
  done();
  const [a, b] = await Promise.all([late, loadDeck(cover, other)]);
  const one = JSON.stringify(a.requests), two = JSON.stringify(b.requests);
  expect(one).toContain("© Late"); expect(one).not.toContain("© Other");
  expect(two).toContain("© Other"); expect(two).not.toContain("© Late");
});
