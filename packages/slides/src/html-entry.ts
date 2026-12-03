// index.html の中で動く入口（html.ts がまとめて埋め込む）。埋め込んだ JSON を読み、browser と viewer で描く。
import type { Metrics } from "@od/core/font";
import type { Diagnostic } from "./lint.ts";
import { createRenderer } from "./renderer.ts";
import { mountViewer } from "./viewer.ts";

const data = JSON.parse(document.getElementById("od-data")!.textContent!) as { deck: Parameters<typeof mountViewer>[1]; images: Record<string, string>; metrics: Metrics[]; diagnostics: Diagnostic[] };
const renderer = createRenderer({ resolveImage: (u) => data.images[u] ?? null, metrics: data.metrics });
mountViewer(document.getElementById("od-root")!, data.deck, { renderer, diagnostics: data.diagnostics });
