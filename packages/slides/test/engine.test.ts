// deck.json から組む要求まで（ページを解く → Deck → resolved）を通して、Python の見本と比べる。文節も JS の BudouX で分ける。
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { state } from "@od/core/text";
import { loadDeck } from "../src/engine.ts";

const root = join(import.meta.dir, "../../..");
const read = (theme: string, f: string) => JSON.parse(readFileSync(join(root, "fixtures/python", theme, f), "utf8"));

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
