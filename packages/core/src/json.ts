/** キーを並べた JSON。中身が同じなら、キーの順や 7 と 7.0 の書き方によらず同じ文字になる（ページの中身のハッシュと比較に使う）。
 * undefined のキーは JSON.stringify と同じく書かない。 */
export const canonJson = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canonJson).join(",")}]`
    : v !== null && typeof v === "object" ? `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${canonJson((v as Record<string, unknown>)[k])}`).join(",")}}`
    : JSON.stringify(v) ?? "null";
