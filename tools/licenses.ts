// npm と単体バイナリで同じ依存の表示を使う。npm に許諾がない依存だけ、版を固定した原文で補う。
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join } from "node:path";

const root = join(import.meta.dir, "..");
export function writeLicenses(output: string, binary = false): void {
  const seen = new Set<string>(), notices = new Map<string, string>();
  const deps = (p: { dependencies?: Record<string, string> }) => Object.keys(p.dependencies ?? {}).filter((d) => !d.startsWith("@od/") && !isBuiltin(d));
  function walk(name: string, from: string): void {
    let dir = from;
    while (!existsSync(join(dir, "node_modules", name, "package.json"))) {
      if (dir === dirname(dir)) throw new Error(`${name} が node_modules にない（bun install）`);
      dir = dirname(dir);
    }
    const at = join(dir, "node_modules", name);
    if (seen.has(at)) return;
    seen.add(at);
    const p = JSON.parse(readFileSync(join(at, "package.json"), "utf8"));
    const files = readdirSync(at, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /^(licen[cs]e|copying|notice)([._-]|$)/i.test(f.name) && !f.parentPath.split(/[\\/]/).slice(at.split(/[\\/]/).length).includes("node_modules"))
      .map((f) => join(f.parentPath, f.name)).sort();
    const supplement = join(root, "tools/licenses", `${name.split("/").pop()}-${p.version}.txt`);
    let text = files.map((f) => readFileSync(f, "utf8").trim()).join("\n\n");
    if (existsSync(supplement)) text += `\n\n${readFileSync(supplement, "utf8").trim()}`;
    if (!text) {
      const readme = readdirSync(at).find((f) => /^readme/i.test(f));
      const content = readme ? readFileSync(join(at, readme), "utf8") : "";
      text = content.match(/^## License\s*\n([\s\S]*)/im)?.[1]?.trim() ?? "";
    }
    if (!text) throw new Error(`${name}@${p.version} の許諾を tools/licenses に補う必要がある`);
    notices.set(`${p.name}@${p.version}`, `## ${p.name}@${p.version}（${p.license ?? "許諾の記載なし"}）\n\n${text}\n`);
    for (const d of deps(p)) walk(d, at);
  }
  for (const pkg of ["slides", "core"]) for (const d of deps(JSON.parse(readFileSync(join(root, "packages", pkg, "package.json"), "utf8")))) walk(d, join(root, "packages", pkg));
  if (binary) {
    const version = readFileSync(join(root, ".bun-version"), "utf8").trim();
    notices.set("Bun", `## Bun ${version}\n\n${readFileSync(join(root, "tools/licenses", `bun-${version}.txt`), "utf8")}`);
  }
  writeFileSync(output, `# 同梱した依存の許諾\n\n${[...notices.values()].sort().join("\n")}`);
}

if (import.meta.main) writeLicenses(process.argv[2]!, process.argv[3] === "--binary");
