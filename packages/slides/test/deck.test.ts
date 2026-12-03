// fixtures/python/<theme>/resolved.json を、specPage と同じ呼び出しで Deck に流し、要求・マスター・presentations.get の形を期待値（fixtures/slides）と比べる。
import { expect, test } from "bun:test";
import { matchFx, readFx } from "./fixtures.ts";
import { replay, THEMES } from "./replay.ts";

for (const theme of THEMES)
  test(`deck ${theme}`, () => {
    const r = replay(theme);
    expect(r.masters).toEqual(readFx(`python/${theme}/masters.json`)); // マスターは箱を描かないので Python と同じ
    matchFx(`slides/${theme}/meta.json`, r.meta);
    matchFx(`slides/${theme}/requests.json`, r.requests);
    matchFx(`slides/${theme}/local.json`, r.local);
  });
