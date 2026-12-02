// 出荷前レビューの回帰テスト。Google は呼ばない。
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as slides from "od-slides";
import * as core from "@od/core";
import { guard, pptxOf } from "../src/google/drive.ts";
import { setToken } from "../src/google/auth.ts";
import { config, request } from "../src/google/request.ts";
import { net } from "../src/google/net.ts";
import { serializedRebuild } from "../src/rebuild.ts";
import { upgradeDeckV2 } from "../src/upgrade.ts";

test("パッケージの root export からライブラリを読み込める", () => {
  expect(typeof slides.loadDeck).toBe("function");
  expect(typeof slides.build).toBe("function");
  expect(typeof slides.createRenderer).toBe("function");
  expect(core.pyRound(2.5)).toBe(2);
});

test("画像を運ぶ PPTX は PATH に Node/npm がなくても作れる（PNG・SVG）", async () => {
  const d = mkdtempSync(join(tmpdir(), "od-carrier-"));
  const path = process.env.PATH;
  try {
    const png = join(d, "a.png"), svg = join(d, "b.svg");
    writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aUZkAAAAASUVORK5CYII=", "base64"));
    writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="6"><rect width="12" height="6" fill="red"/></svg>');
    process.env.PATH = d;
    const pptx = await pptxOf([png, svg]);
    expect(Buffer.from(pptx.slice(0, 2)).toString()).toBe("PK");
    process.env.PATH = path;
    const f = join(d, "images.pptx");
    writeFileSync(f, pptx);
    const names = execFileSync("unzip", ["-Z1", f], { encoding: "utf8" });
    expect(names).toContain("ppt/slides/slide1.xml");
    expect(names).toContain("ppt/slides/slide2.xml");
    expect(names.match(/ppt\/media\/[^\n]+\.png/g)?.length).toBe(2);
  } finally {
    if (path === undefined) delete process.env.PATH; else process.env.PATH = path;
    rmSync(d, { recursive: true, force: true });
  }
});

test("upgrade はフォルダ外・絶対パス・symlink の原稿を事前比較より前に止める", async () => {
  const d = mkdtempSync(join(tmpdir(), "od-upgrade-boundary-"));
  try {
    const root = join(d, "deck"), shared = join(d, "shared");
    mkdirSync(root); mkdirSync(shared);
    const page = join(shared, "page.json");
    const original = JSON.stringify({ apiVersion: "slides/v1", kind: "page", title: "t" });
    writeFileSync(page, original);
    symlinkSync(page, join(root, "link.json"));
    const deck = join(root, "deck.json");
    for (const ref of ["../shared/page.json", page, "link.json"]) {
      const text = JSON.stringify({ apiVersion: "slides/v1", kind: "deck", name: "test", pages: [ref] });
      writeFileSync(deck, text);
      await expect(upgradeDeckV2(deck, { copyright: "© Example" })).rejects.toThrow("相対パスだけ扱う");
      expect(readFileSync(page, "utf8")).toBe(original);
      expect(readFileSync(deck, "utf8")).toBe(text);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("REST の quota project は明示設定、環境変数、ADC の順で選ぶ", async () => {
  const d = mkdtempSync(join(tmpdir(), "od-quota-"));
  const env = { ...process.env }, fetch = net.fetch, project = config.quotaProject;
  try {
    const f = join(d, "adc.json");
    writeFileSync(f, JSON.stringify({ quota_project_id: "adc-project" }));
    process.env.GOOGLE_APPLICATION_CREDENTIALS = f;
    delete process.env.GOOGLE_CLOUD_QUOTA_PROJECT;
    config.quotaProject = undefined;
    setToken("test");
    let got: string | undefined;
    net.fetch = async (_, init) => { got = (init.headers as Record<string, string>)["x-goog-user-project"]; return new Response("{}"); };
    await request("GET", "https://slides.googleapis.com/test");
    expect(got).toBe("adc-project");
    process.env.GOOGLE_CLOUD_QUOTA_PROJECT = "env-project";
    await request("GET", "https://slides.googleapis.com/test");
    expect(got).toBe("env-project");
    config.quotaProject = "explicit-project";
    await request("GET", "https://slides.googleapis.com/test");
    expect(got).toBe("explicit-project");
    config.quotaProject = undefined;
    delete process.env.GOOGLE_CLOUD_QUOTA_PROJECT;
    writeFileSync(f, "{}");
    await request("GET", "https://slides.googleapis.com/test");
    expect(got).toBeUndefined();
  } finally {
    process.env = env; net.fetch = fetch; config.quotaProject = project; setToken(null);
    rmSync(d, { recursive: true, force: true });
  }
});

test("再描画は直列に回り、実行中の変更を最新の 1 回にまとめる", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  let source = "old", shown = "", active = 0, peak = 0;
  const seen: string[] = [];
  const rebuild = serializedRebuild(async () => {
    active++; peak = Math.max(peak, active);
    const value = source; seen.push(value);
    if (value === "old") await gate;
    shown = value; active--;
  });
  const first = rebuild();
  source = "middle"; const middle = rebuild();
  source = "latest"; const last = rebuild();
  release();
  await Promise.all([first, middle, last]);
  expect(peak).toBe(1);
  expect(seen).toEqual(["old", "latest"]);
  expect(shown).toBe("latest");
  source = "next"; await rebuild(); expect(shown).toBe("next");
});

test("描き直しが失敗しても、次の変更でやり直せる", async () => {
  let fail = true;
  const rebuild = serializedRebuild(async () => { if (fail) throw new Error("test"); });
  await expect(rebuild()).rejects.toThrow("test");
  fail = false;
  await rebuild();
});

test("guard は 101 件目以降の未解決コメントも止め、途中の取得失敗を無視しない", async () => {
  const fetch = net.fetch, err = net.err;
  setToken("test");
  let calls = 0, failSecond = false;
  try {
    net.err = () => {};
    net.fetch = async (url) => {
      if (!url.includes("/comments?")) return new Response(JSON.stringify({ appProperties: { revision: "r1" } }));
      calls++;
      expect(url).toContain("fields=nextPageToken,");
      if (url.includes("pageToken=")) {
        expect(url).toContain("pageToken=next%2Bpage");
        if (failSecond) throw new Error("page failed");
        return new Response(JSON.stringify({ comments: [{ id: "open", content: "確認する", resolved: false }] }));
      }
      return new Response(JSON.stringify({ comments: Array.from({ length: 100 }, (_, i) => ({ id: String(i), resolved: true })), nextPageToken: "next+page" }));
    };
    await expect(guard("deck", "r1", "revision", "原稿")).rejects.toThrow("未解決のコメントが 1 件ある");
    expect(calls).toBe(2);
    expect(await guard("deck", "r1", "revision", "原稿", { stop: false })).toEqual(["未解決のコメントが 1 件ある"]);
    failSecond = true;
    // request が取り直しても、取れないページを読み飛ばさない。
    const sleep = net.sleep;
    try {
      net.sleep = async () => {};
      await expect(guard("deck", "r1", "revision", "原稿")).rejects.toThrow("page failed");
    } finally { net.sleep = sleep; }
  } finally { net.fetch = fetch; net.err = err; setToken(null); }
});


test("viewer は未登録・読み込み失敗・太さ不足の書体を欠落として返す", async () => {
  const { missingFonts } = await import("../src/viewer.ts");
  const required = ["Absent:400", "Broken:400", "Regular:700", "Variable:700", "Quoted:400"];
  const faces = [
    { family: "Broken", weight: "normal", status: "error" },
    { family: "Regular", weight: "400", status: "loaded" },
    { family: "Variable", weight: "100 900", status: "loaded" },
    { family: '"Quoted"', weight: "normal", status: "loaded" },
  ] as const;
  // 実際の FontFaceSet と同じく、未登録の family でも check は true を返す。
  expect(missingFonts(required, faces, () => true)).toEqual(required.slice(0, 3));
  expect(missingFonts(["Variable:700"], faces, () => false)).toEqual(["Variable:700"]);
});


test("コンパイルは入れ子の specimen を待てて、外側の別処理とは重ならない", async () => {
  const { compile } = await import("../src/compile.ts");
  const seen: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const first = compile(async () => {
    seen.push("start");
    await gate;
    await compile(async () => { seen.push("nested"); });
    seen.push("end");
  });
  const second = compile(async () => { seen.push("second"); });
  await Promise.resolve();
  expect(seen).toEqual(["start"]);
  release(); await Promise.all([first, second]);
  expect(seen).toEqual(["start", "nested", "end", "second"]);
});
