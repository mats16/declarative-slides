// browser が作った SVG を並べて見せる（ページ送り、画面に合わせた拡大縮小、全画面、ノート）。配置は決めない。
// 厳しい CSP（script-src 'self'）で動くように、eval も new Function もインラインのハンドラーも使わない。見た目は CSSOM（el.style）で書き、style 属性の文字列を書かない。
import type { FontInput, Presentation, Renderer } from "./browser.ts";
import type { Diagnostic } from "./lint.ts";

export type Viewer = { show(i: number): void; next(): void; prev(): void; update(deck: Presentation): void; readonly page: number; destroy(): void };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, css: Partial<CSSStyleDeclaration> = {}, text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e.style, css);
  if (text) e.textContent = text;
  return e;
}

// FontFaceSet.check は未登録の family にも true を返すため、登録と読み込みも調べる。
export function missingFonts(required: string[], faces: Iterable<Pick<FontFace, "family" | "weight" | "status">>, check: (font: string) => boolean): string[] {
  const registered = [...faces];
  const family = (s: string): string => s.replace(/^["']|["']$/g, "").toLowerCase();
  return required.filter((key) => {
    const split = key.lastIndexOf(":");
    const name = key.slice(0, split), weight = Number(key.slice(split + 1));
    const found = registered.some((face) => {
      const weights = face.weight.replace(/normal/g, "400").replace(/bold/g, "700").split(/\s+/).map(Number);
      return family(face.family) === family(name) && face.status === "loaded" && weight >= weights[0]! && weight <= (weights[1] ?? weights[0]!);
    });
    return !found || !check(`${weight} 12px "${name}"`);
  });
}

/** root の中にビューアーを作る。fonts は FontFace で登録する（@font-face で読んである書体は渡さなくてよい）。diagnostics は lint の結果（CLI と同じデータ） */
export function mountViewer(root: HTMLElement, deck: Presentation, o: { renderer: Renderer; start?: number; fonts?: FontInput[]; diagnostics?: Diagnostic[] }): Viewer {
  let cur = deck, page = 0, notesOpen = false, checksOpen = false;
  const fonts = o.fonts ?? o.renderer.fonts;
  const loaded = Promise.all(fonts.map((f) => {
    const face = new FontFace(f.family, f.data instanceof Uint8Array ? f.data.slice().buffer : f.data, { weight: String(f.weight ?? 400) });
    (document.fonts as unknown as Set<FontFace>).add(face); // lib.dom の型に add がない
    return face.load().catch(() => null);
  }));

  Object.assign(root.style, { display: "flex", flexDirection: "column", background: "#202124", color: "#e8eaed", font: "13px system-ui, sans-serif", height: "100%", outline: "none" });
  root.tabIndex = 0;
  const stage = el("div", { flex: "1", minHeight: "0", display: "flex", alignItems: "center", justifyContent: "center", padding: "12px", position: "relative" });
  const mark = el("div", { position: "absolute", top: "16px", right: "16px", background: "#d93025", color: "#fff", padding: "2px 8px", borderRadius: "4px", display: "none" });
  const bar = el("div", { display: "flex", gap: "8px", alignItems: "center", justifyContent: "center", padding: "6px" });
  const btn = (label: string, title: string, fn: () => void): HTMLButtonElement => {
    const b = el("button", { background: "#3c4043", color: "inherit", border: "0", borderRadius: "4px", padding: "4px 10px", cursor: "pointer" }, label);
    b.type = "button";
    b.title = title;
    b.addEventListener("click", fn);
    return b;
  };
  const counter = el("span", { minWidth: "64px", textAlign: "center" });
  const notes = el("aside", { display: "none", maxHeight: "30%", overflow: "auto", padding: "8px 16px", background: "#2d2e30", whiteSpace: "pre-wrap" });
  const checks = el("aside", { display: "none", maxHeight: "30%", overflow: "auto", padding: "8px 16px", background: "#2d2e30", whiteSpace: "pre-wrap" });
  const toggleChecks = (): void => { checksOpen = !checksOpen; checks.style.display = checksOpen ? "block" : "none"; };
  const checkBtn = btn("点検", "lint の指摘（L）", toggleChecks);
  bar.append(btn("◀", "前のページ（←）", () => show(page - 1)), counter, btn("▶", "次のページ（→）", () => show(page + 1)),
    btn("ノート", "ノート（N）", () => { notesOpen = !notesOpen; notes.style.display = notesOpen ? "block" : "none"; }), checkBtn,
    btn("全画面", "全画面（F）", () => void (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.())));
  stage.append(mark);
  root.replaceChildren(stage, bar, notes, checks);

  function show(i: number): void {
    const n = o.renderer.pageCount(cur);
    if (!n) return;
    page = Math.max(0, Math.min(n - 1, i));
    const r = o.renderer.renderPage(cur, page);
    const doc = new DOMParser().parseFromString(r.svg, "image/svg+xml"); // innerHTML ではなく XML として読む（SVG の中の文字は escape 済み）
    const svg = document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    Object.assign(svg.style, { maxWidth: "100%", maxHeight: "100%" });
    svg.style.setProperty("text-spacing-trim", "space-all"); // Chrome の既定は続く約物（「）、」）を詰め、engine の行の幅と Google からずれる
    stage.querySelector("svg")?.remove();
    stage.prepend(svg);
    counter.textContent = `${page + 1} / ${n}`;
    notes.textContent = r.notes || "（ノートなし）";
    const ds = (o.diagnostics ?? []).filter((d) => d.page === page + 1 || d.page === 0); // デッキ全体の指摘はどのページにも出す
    checkBtn.textContent = `点検 ${ds.length}`;
    checks.textContent = ds.map((d) => `${d.severity === "error" ? "要修正" : "要確認"} [${d.rule}] ${d.page ? "" : "デッキ: "}${d.message}${d.where ? `（${d.where}）` : ""}`).join("\n") || "（指摘なし）";
    if (location.hash !== `#p${page + 1}`) history.replaceState(null, "", `#p${page + 1}`);
    // 書体が使えていなければ印を出す（黙って代わりの書体で描かない。計画の「書体をそろえる」）
    void loaded.then(() => document.fonts.ready).then(() => {
      const bad = missingFonts(r.fonts, document.fonts as unknown as Iterable<FontFace>, (font) => document.fonts.check(font));
      mark.textContent = bad.length ? `書体がない: ${bad.join("、")}` : "";
      mark.style.display = bad.length ? "block" : "none";
    });
  }
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") show(page + 1);
    else if (e.key === "ArrowLeft" || e.key === "PageUp") show(page - 1);
    else if (e.key === "Home") show(0);
    else if (e.key === "End") show(Infinity);
    else if (e.key === "f" || e.key === "F") void (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.());
    else if (e.key === "n" || e.key === "N") { notesOpen = !notesOpen; notes.style.display = notesOpen ? "block" : "none"; }
    else if (e.key === "l" || e.key === "L") toggleChecks();
    else return;
    e.preventDefault();
  };
  const onHash = (): void => { const m = /^#p(\d+)$/.exec(location.hash); if (m) show(Number(m[1]) - 1); }; // ページへのリンク（#p12）
  root.addEventListener("keydown", onKey);
  window.addEventListener("hashchange", onHash);
  const h = /^#p(\d+)$/.exec(location.hash);
  show(o.start ?? (h ? Number(h[1]) - 1 : 0));
  root.focus();
  return {
    show, next: () => show(page + 1), prev: () => show(page - 1),
    update(d) { cur = d; show(page); }, // ライブの更新で変わったデッキを描き直す
    get page() { return page; },
    destroy() { root.removeEventListener("keydown", onKey); window.removeEventListener("hashchange", onHash); root.replaceChildren(); },
  };
}
