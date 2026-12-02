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
