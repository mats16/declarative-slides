import { expect, test } from "bun:test";
import { emWidth, estLines, lineBreaks, phraseParts, state, useFont, wrapLines } from "../src/text.ts";
import { chars, fsum, pyRound } from "../src/py.ts";
import fx from "../../../fixtures/python/text.json";

test("pyRound は Python の round と同じ", () => {
  expect([pyRound(0.5), pyRound(1.5), pyRound(2.5), pyRound(-0.5), pyRound(2.675, 2), pyRound(1.0005, 3), pyRound(0.125, 2), pyRound(1234.5678, -2)]).toEqual([0, 2, 2, -0, 2.67, 1, 0.12, 1200]);
  expect(fsum([0.1, 0.2, 0.3])).toBe(0.6);
});

test("字幅と改行は Python と同じ", () => {
  state.phrases = new Map(Object.entries(fx.phrases).map(([k, v]) => [k, v === null ? null : new Set(v as number[])]));
  let bad = 0;
  for (const c of fx.cases as any[]) {
    useFont(c.font);
    const t = chars(c.t);
    const ws = t.map((ch) => (emWidth(ch, c.mono, c.bold) * c.size) / 72);
    const got = { em: emWidth(c.t, c.mono, c.bold), wrap: wrapLines(c.t, c.avail, c.size, c.mono, c.bold), breaks: lineBreaks(t, ws, c.avail), est: estLines(c.t, c.avail, c.size, c.mono, c.bold), parts: phraseParts(c.t, c.avail, c.size, c.bold, c.mono) };
    const want = { em: c.em, wrap: c.wrap, breaks: c.breaks, est: c.est, parts: c.parts };
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      if (bad++ < 3) console.log(c.t, c.avail, c.size, JSON.stringify(got), JSON.stringify(want));
    }
  }
  useFont("Noto Sans JP");
  expect(bad).toBe(0);
});
