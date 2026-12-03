import { expect, test } from "bun:test";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { mountViewer } from "../src/viewer.ts";

const CHROME = process.env.OD_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

async function inBrowser(run: (mount: typeof mountViewer) => void): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "od-viewer-"));
  try {
    const bundle = await Bun.build({ entrypoints: [join(import.meta.dir, "../src/viewer.ts")], target: "browser", format: "esm" });
    if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
    const module = `data:text/javascript;base64,${Buffer.from(await bundle.outputs[0]!.text()).toString("base64")}`;
    const html = join(dir, "index.html");
    writeFileSync(html, `<!doctype html><meta charset="utf-8"><div id="root" style="height:540px"></div><script type="module">
import { mountViewer } from "${module}";
const result = document.createElement("pre"); result.id = "viewer-result";
try { (${run.toString()})(mountViewer); result.textContent = "pass"; }
catch (e) { result.textContent = String(e); }
document.body.append(result);
</script>`);
    const { stdout } = await promisify(execFile)(CHROME, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${join(dir, "profile")}`,
      "--virtual-time-budget=1000", "--dump-dom", pathToFileURL(html).href], { timeout: 60_000, maxBuffer: 4 << 20 });
    expect(/<pre id="viewer-result">([^]*?)<\/pre>/.exec(stdout)?.[1]).toBe("pass");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test.skipIf(!existsSync(CHROME))("操作ボタンの Space を奪わず、メニューと色の窓に入り、閉じると戻る", async () => {
  await inBrowser((mount) => {
    const root = document.getElementById("root")!;
    const viewer = mount(root, { slides: [{}, {}] }, { renderer: {
      fonts: [], pageCount: (d) => d.slides!.length,
      renderPage: () => ({ svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"/>', notes: "", fonts: [], warnings: [] }),
    } });
    const check = (ok: boolean, message: string) => { if (!ok) throw new Error(message); };
    const key = (target: Element, name: string, shiftKey = false) => {
      const event = new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    };
    const more = root.querySelector<HTMLButtonElement>('[aria-label="そのほかの操作"]')!;
    const menu = root.querySelector<HTMLElement>('[role="menu"]')!;
    more.focus();
    check(!key(more, " ").defaultPrevented && viewer.page === 0, "Space はボタンの標準操作に残す");
    check(menu.parentElement!.style.opacity === "1", "ボタンにフォーカスを残したままキーを押してもパネルを出す");
    more.click();
    check(document.activeElement === menu.querySelector("button"), "開くと最初の項目にフォーカスする");
    check(Boolean(more.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING), "Tab の順でトリガーの後にメニューがある");
    const first = menu.querySelector("button")!;
    check(!key(first, " ").defaultPrevented, "メニューの項目でも Space を残す");
    first.click();
    check(document.activeElement === more && menu.style.display === "none", "項目を押すとトリガーに戻る");
    key(more, " "); more.click();
    check(document.activeElement === first && menu.style.display === "block", "もう一度キーで開いても最初の項目に入る");
    key(document.activeElement!, "Escape");
    check(document.activeElement === more && menu.style.display === "none", "Escape でトリガーに戻る");
    root.focus(); key(root, "L", true);
    const pen = root.querySelector<HTMLButtonElement>('[aria-label="ペンの色"]')!;
    pen.focus(); pen.click();
    const red = root.querySelector<HTMLButtonElement>('[aria-label="ペンの色: 赤"]')!;
    const blue = root.querySelector<HTMLButtonElement>('[aria-label="ペンの色: 青"]')!;
    check(document.activeElement === red, "色の窓は選択色から操作できる");
    blue.focus();
    check(!key(blue, " ").defaultPrevented, "色のボタンでも Space を残す");
    blue.click();
    check(document.activeElement === pen && pen.getAttribute("aria-expanded") === "false", "色を選ぶとペンに戻る");
    pen.click();
    check(document.activeElement === blue, "選んだ青で色の窓を開く");
    key(blue, "Escape");
    check(document.activeElement === pen, "色の窓も Escape で戻る");
    pen.click(); key(blue, "L", true);
    check(document.activeElement === root, "ペンを止めても非表示のボタンにフォーカスを残さない");
    key(root, " ");
    check(viewer.page === 1, "ビューアー自身の Space はページを送る");
    const num = root.querySelector("input")!;
    num.focus(); key(num, "Escape");
    check(document.activeElement === root && menu.parentElement!.style.opacity === "0", "ページ番号から Escape で戻るとパネルも隠す");
    viewer.destroy();
  });
}, 60_000);

test.skipIf(!existsSync(CHROME))("同じページへの移動は線を残し、ページ移動とデッキ更新は線を消す", async () => {
  await inBrowser((mount) => {
    const root = document.getElementById("root")!;
    const deck = { slides: [{}, {}] };
    const viewer = mount(root, deck, { renderer: {
      fonts: [], pageCount: (d) => d.slides!.length,
      renderPage: () => ({ svg: '<svg xmlns="http://www.w3.org/2000/svg" id="page" viewBox="0 0 960 540"/>', notes: "", fonts: [], warnings: [] }),
    } });
    const strokes = root.querySelector("#page")!.nextElementSibling!.firstElementChild!;
    const add = () => strokes.append(document.createElementNS("http://www.w3.org/2000/svg", "polyline"));
    const count = (n: number) => { if (strokes.childElementCount !== n) throw new Error(`線が ${n} 本でない`); };
    add(); viewer.prev(); count(1);
    viewer.show(0); count(1);
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })); count(1);
    const num = root.querySelector("input")!;
    num.value = "1";
    num.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); count(1);
    window.dispatchEvent(new HashChangeEvent("hashchange")); count(1);
    viewer.next(); count(0);
    add(); viewer.next(); count(1);
    viewer.show(999); count(1);
    viewer.prev(); count(0);
    add(); viewer.update(deck); count(0);
    viewer.destroy();
  });
}, 60_000);
