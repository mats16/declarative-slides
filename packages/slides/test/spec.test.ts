// spec（JSON のページを解く層）の解いた形・止める文・警告。
// 見本: fixtures/python（Python 版が解いた形。解いた形はまだ同じ）と fixtures/spec（Python 版から写し、slides/v2 からは自前の期待値。OD_WRITE_FIXTURES=1 で書き直す）。
import { afterAll, describe, expect, test } from "bun:test";
import { isDeepStrictEqual } from "node:util";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FONT } from "@od/core/brand";
import { OdError } from "@od/core/errors";
import { state, useFont, type Part, type Parts } from "@od/core/text";
import { FIXED, NAMED, ROLE, VISUAL } from "../src/consts.ts";
import { barTicks, commaNum, decFixed, places } from "../src/spec/decimal.ts";
import { specDeck, specWhere, type SpecDeck } from "../src/spec/files.ts";
import { env } from "../src/spec/page.ts";
import { dumpJson, parseJson } from "../src/spec/json.ts";
import { dist, fixed, floatRepr, isFloat, pyRepr, splitlines } from "../src/spec/py.ts";
import { layoutDefs } from "../src/layouts.ts";
import { themeColorsFromV2 } from "../src/spec/v2.ts";
import { matchFx } from "./fixtures.ts";
import { specBrief, specFromDeck, specOutHits, specSchema, specPromoteRaw, type Obj } from "../src/spec/schema.ts";

const root = join(import.meta.dir, "../../..");
const fx = (...p: string[]): any => parseJson(readFileSync(join(root, "fixtures", ...p), "utf8")); // float の印を残す
const ASSETS = join(root, "fixtures", "assets");

/** 記録する Deck。ID は本物と同じ形（r0_0001 …）で、card・code は箱の ID を anchor に残す。 */
class FakeDeck implements SpecDeck {
  slides: string[] = [];
  pageNames: Record<string, string> = {};
  anchor: string | null = null;
  resolved: Obj[] = [];
  specIndex: Record<string, [string, string][]> = {};
  specEsc: [string, string, string][] = [];
  readFiles: string[] = [];
  pageFiles: Record<string, string> = {};
  warnings: string[] = [];
  calls: [string, string, Obj][] = [];
  layoutDefs = layoutDefs({});
  pageLayouts: Record<string, string> = {};
  n = 0;
  oid(): string {
    return `r0_${String(++this.n).padStart(4, "0")}`;
  }
  warn(msg: string): void {
    this.warnings.push(`[p${this.slides.length}] ${msg}`);
  }
  private newPage(kind: string, kw: Obj): string {
    const s = this.oid();
    this.slides.push(s);
    this.pageLayouts[s] = kw.pageLayout ?? "page";
    this.calls.push([kind, s, kw]);
    return s;
  }
  page = (kw: Obj) => this.newPage("page", kw);
  cover = (kw: Obj) => this.newPage("cover", kw);
  divider = (kw: Obj) => this.newPage("divider", kw);
  slide = (kw: Obj) => this.newPage("slide", kw);
  private el(call: string) {
    return (sid: string, kw: Obj): string => {
      this.calls.push([call, sid, kw]);
      const id = this.oid();
      this.anchor = call === "card" || call === "code" ? this.oid() : id;
      return id;
    };
  }
  mark = (): number => this.calls.length;
  groupSince = (): null => null;
  toBack = (): void => undefined;
  text = this.el("text");
  label = this.el("label");
  card = this.el("card");
  code = this.el("code");
  table = this.el("table");
  arrow = this.el("arrow");
  image = this.el("image");
  icon = this.el("icon");
  num = this.el("num");
  box = this.el("box");
  band(sid: string, head: string, sub: string | null = null): number {
    this.calls.push(["band", sid, { head, sub }]);
    return 0;
  }
  source(sid: string, parts: Parts): Part[] {
    const ps: Part[] = typeof parts === "string" ? [parts] : [...parts];
    const first = typeof ps[0] === "string" ? ps[0] : ps[0]![0];
    if (!/^(出典|Sources?)[：:]/.test(first)) ps.unshift("出典: "); // gapi.source_head（日本語の資料）
    this.calls.push(["source", sid, { parts: ps }]);
    return ps;
  }
  note(sid: string, text: string): void {
    this.calls.push(["note", sid, { text }]);
  }
}

/** hex_of（use_theme・use_palette のあと）。テーマの colors から。 */
function themeHex(colors: Record<string, string>): (c: string) => string {
  const palette: Record<string, string> = { ...VISUAL, ...Object.fromEntries(Object.entries(ROLE).filter(([k]) => k in colors).map(([k, s]) => [s, colors[k]!])) };
  const fixedC = Object.fromEntries(Object.entries(FIXED).map(([k, v]) => [k, (colors[k] ?? v).toUpperCase()]));
  const swap: Record<string, string> = Object.fromEntries(Object.entries(FIXED).filter(([k, v]) => fixedC[k] !== v).map(([k, v]) => [v, fixedC[k]!]));
  const named: Record<string, string> = Object.fromEntries(Object.keys(NAMED).filter((k) => k in colors).map((k) => [k, colors[k]!.toUpperCase()]));
  return (c) => {
    c = c in named ? named[c]! : ((x) => swap[x.toUpperCase()] ?? x)(NAMED[c] ?? c);
    return palette[c] ?? c;
  };
}

const plain = (o: unknown): any => JSON.parse(JSON.stringify(o));
const setPhrases = (p: Record<string, number[] | null>): void => {
  state.phrases = new Map(Object.entries(p).map(([k, v]) => [k, v === null ? null : new Set(v)]));
  state.collect = null;
};
env.asset = (p) => join(ASSETS, p);

describe("samples", () => {
  for (const theme of ["navy", "white", "blue"]) {
    test(theme, () => {
      setPhrases(fx("python", theme, "phrases.json"));
      useFont(FONT);
      env.hexOf = themeHex(themeColorsFromV2(JSON.parse(readFileSync(join(root, "packages/slides/themes", `${theme}.json`), "utf8")).colors, theme));
      const d = new FakeDeck();
      specDeck(d, join(root, "fixtures/samples/deck.json"));
      const want = JSON.parse(readFileSync(join(root, "fixtures/python", theme, "resolved.json"), "utf8").replace(/"[^"]*\/skills\/build-slides\/assets/g, '"<assets>'));
      const got = JSON.parse(JSON.stringify(d.resolved).replaceAll(ASSETS, "<assets>"));
      expect(got.length).toBe(want.length);
      for (let i = 0; i < want.length; i++) expect(got[i]).toEqual(want[i]);
      expect(d.warnings).toEqual(fx("python", theme, "meta.json").warnings);
      expect(d.slides.length).toBe(fx("python", theme, "meta.json").slides.length);
    });
  }
});

const WRITE = !!process.env.OD_WRITE_FIXTURES;
const write = (name: string, o: unknown) => writeFileSync(join(root, "fixtures/spec", name), dumpJson(o) + "\n");

// 2026-12-03 から Python 版と別に持つ（テーマの pageLayouts・footer、ページの pageLayout・areas・background など。docs/slides-layouts.md）
test("schema", () => {
  matchFx("slides/schema.json", specSchema());
});

const misc = fx("spec", "misc.json");

test("brief", () => {
  if (WRITE) misc.brief = specBrief(), write("misc.json", misc);
  expect(specBrief()).toBe(misc.brief);
});

describe("cases", () => {
  const files: { json: Record<string, unknown>; raw: Record<string, string> } = fx("spec", "files.json");
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "odo_spec_")));
  for (const [name, o] of Object.entries(files.json)) {
    mkdirSync(dirname(join(tmp, name)), { recursive: true });
    writeFileSync(join(tmp, name), JSON.stringify(o));
  }
  for (const [name, t] of Object.entries(files.raw)) writeFileSync(join(tmp, name), t);
  const norm = (s: string): string => s.replaceAll(tmp, "<cwd>").replaceAll(ASSETS, "<assets>");
  const cases = fx("spec", "cases.json");
  afterAll(() => { if (WRITE) write("cases.json", cases); });
  for (const c of cases) {
    test(c.name, () => {
      setPhrases({});
      useFont(FONT);
      env.hexOf = themeHex({});
      const d = new FakeDeck();
      const cwd = process.cwd();
      process.chdir(tmp);
      let error: string | null = null;
      try {
        specDeck(d, c.src);
      } catch (x) {
        if (!(x instanceof OdError)) throw x;
        error = norm(x.message);
      } finally {
        process.chdir(cwd);
      }
      if (WRITE) {
        const got: Obj = { ok: error === null, error, warnings: d.warnings.map(norm) };
        if (error === null) Object.assign(got, { resolved: JSON.parse(norm(JSON.stringify(d.resolved))), index: d.slides.map((s) => d.specIndex[s] ?? []), hits: specOutHits(d), page_names: Object.keys(d.pageNames).sort() });
        for (const [k, v] of Object.entries(got)) if (!isDeepStrictEqual(plain(c[k]), v)) c[k] = v;
        for (const k of ["resolved", "index", "hits", "page_names"]) if (error !== null) delete c[k];
      }
      expect(error).toBe(c.error);
      expect(d.warnings.map(norm)).toEqual(c.warnings);
      if (!c.ok) return;
      expect(JSON.parse(norm(JSON.stringify(d.resolved)))).toEqual(c.resolved);
      expect(d.slides.map((s) => d.specIndex[s] ?? [])).toEqual(c.index);
      expect(specOutHits(d)).toEqual(c.hits);
      expect(Object.keys(d.pageNames).sort()).toEqual(c.page_names);
    });
  }
});

test("spec_where", () => {
  setPhrases({});
  const d = new FakeDeck();
  specDeck(d, { title: "見出しの文", body: [{ type: "text", text: "同じ文で始まる部品" }, { type: "text", text: "同じ文で始まる部品 2" }, { type: "text", text: "別の<br>改行のある文" }] });
  const where = specWhere(d);
  for (const [hit, want] of misc.where) expect(where(hit)).toBe(want);
});

test("bar_ticks", () => {
  for (const [t, over, want] of misc.ticks) expect(barTicks(t, over)).toEqual(want);
});

test("spec_from_deck", () => {
  for (const row of misc.from_deck) expect(specFromDeck(row[0], row[1], row[2], isFloat(row, 2))).toEqual(row[3]);
});

test("spec_upgrade の候補は Python と同じ", () => {
  const value = parseJson(misc.upgrade.in);
  expect(specPromoteRaw(value)).toBe(misc.upgrade.n);
  expect(dumpJson(value) + "\n").toBe(misc.upgrade.out);
});

test("math.dist", () => {
  for (const [p, q, want] of misc.dist) expect(dist(p, q)).toBe(want);
});

test("python formatting", () => {
  expect([floatRepr(2), floatRepr(1e-5), floatRepr(1.5e16), floatRepr(0.1 + 0.2), floatRepr(123456.5)]).toEqual(["2.0", "1e-05", "1.5e+16", "0.30000000000000004", "123456.5"]);
  expect([fixed(0.125), fixed(0.375), fixed(-0.001), fixed(2.675), fixed(1e21, 1)]).toEqual(["0.12", "0.38", "-0.00", "2.67", "1000000000000000000000.0"]);
  expect(pyRepr(["it's", 'a"b', "a'b\"c", "\t\v\u2028", 1, 1.5, true, null, { k: [] }])).toBe(`["it's", 'a"b', 'a\\'b"c', '\\t\\x0b\\u2028', 1, 1.5, True, None, {'k': []}]`);
  expect([splitlines(""), splitlines("a\n"), splitlines("a\r\nb\u2029"), splitlines("\n")]).toEqual([[], ["a"], ["a", "b"], [""]]);
  expect([decFixed(4, 1), decFixed(956217975835.8, 1), decFixed(0.30000000000000004, 1), decFixed(0.25, 1), decFixed(0.35, 1)]).toEqual(["4.0", "956,217,975,835.8", "0.3", "0.2", "0.4"]);
  expect([commaNum(1234567), commaNum(1234.5), commaNum(1e-7), commaNum(1e20)]).toEqual(["1,234,567", "1,234.5", "1e-07", "100,000,000,000,000,000,000"]);
  expect([places(4), places(4.3), places(100), places(1e-7), places(0.1 + 0.2)]).toEqual([0, 1, 0, 7, 17]);
  const o = parseJson('{"a": [1, 2.0, 1e2, -0, -0.0], "b": {"c": 3.0}}') as any;
  expect([isFloat(o.a, 0), isFloat(o.a, 1), isFloat(o.a, 2), isFloat(o.b, "c"), Object.is(o.a[3], 0), Object.is(o.a[4], -0)]).toEqual([false, true, true, true, true, true]);
  expect(dumpJson(o)).toBe('{\n "a": [\n  1,\n  2.0,\n  100.0,\n  0,\n  -0.0\n ],\n "b": {\n  "c": 3.0\n }\n}');
});
