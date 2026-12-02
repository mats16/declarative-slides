// 文節の切れ目（BudouX）。ai-desktools の lint.segment（Python の budoux==0.9.3）と同じ版の JS を使う。
import { loadDefaultJapaneseParser } from "budoux";

let parser: ReturnType<typeof loadDefaultJapaneseParser> | null = null;

/** 文字列ごとの文節の切れ目の位置（コードポイントで数えた、各文節の終わり）の集合。 */
export async function segment(texts: string[]): Promise<Map<string, Set<number>>> {
  parser ??= loadDefaultJapaneseParser();
  const out = new Map<string, Set<number>>();
  for (const t of texts) {
    let at = 0;
    const cuts = new Set<number>();
    for (const chunk of parser.parse(t)) cuts.add((at += Array.from(chunk).length));
    out.set(t, cuts);
  }
  return out;
}
