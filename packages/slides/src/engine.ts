import { compile } from "./compile.ts";
// JSON のデッキを解いて組む要求にする（build_slides.py の deck_context・phrase_prefetch・make_deck・resolved を、JSON のデッキ向けにつないだもの）。
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { segment } from "@od/core/budoux";
import { OdError } from "@od/core/errors";
import { phrasePrefetch } from "@od/core/text";
import { Deck, makeDeck } from "./deck.ts";
import { localJson } from "./local.ts";
import { specDeck } from "./spec/files.ts";
import { env } from "./spec/page.ts";
import { deckContext, hexOf, resolved, useBrand, type Dict } from "./theme.ts";

export type LoadOpts = {
  /** 著作権表示（全ページの左下）。テーマの copyright があればそれが勝つ */
  copyright: string;
  /** 表紙の左下の社名（"" なら置かない） */
  company?: string;
  /** ワークスペースのテーマのファイル（組み込みより勝つ） */
  themeFiles?: string[];
  /** asset("gcp/bigquery.png") を探すフォルダ（先にあるものが勝つ） */
  assetsDirs?: string[];
  /** テーマ（書かなければ deck.json の theme、それもなければ navy） */
  theme?: string;
  /** ID の先頭（既定は時刻から作る） */
  run?: string;
};

export type Loaded = { deck: Deck; pages: Dict; requests: Dict[]; theme: string };

/** deck.json（か 1 ページの JSON）を解いて組む。Google は呼ばない。 */
export async function loadDeck(path: string, o: LoadOpts): Promise<Loaded> {
  return compile(async () => {
    const file = resolve(path);
    const data = JSON.parse(readFileSync(file, "utf8"));
    const name: string = data.kind === "deck" && typeof data.name === "string" ? data.name : "dry";
    const theme = o.theme ?? (data.kind === "deck" && typeof data.theme === "string" ? data.theme : "navy");
    useBrand(o.copyright, o.company ?? "");
    const [, , pages] = deckContext(theme, { themeFiles: o.themeFiles });
    env.hexOf = hexOf;
    env.asset = (p: string) => {
      for (const d of o.assetsDirs ?? []) {
        const f = isAbsolute(d) ? join(d, p) : join(dirname(file), d, p);
        if (existsSync(f)) return f;
      }
      throw new OdError(`assets にない: ${p}（${(o.assetsDirs ?? []).join("、") || "assetsDirs を渡していない"} を見た）`);
    };
    const make = (d: Deck) => void specDeck(d, file);
    await phrasePrefetch(() => make(new Deck(name)), segment);
    const deck = makeDeck(make, name, { run: o.run });
    return { deck, pages, requests: resolved(deck, pages), theme };
  });
}

/** 組む要求を presentations.get の形にする（描画のため、表の行の高さと罫線も入れる）。 */
export const presentationOf = (l: Loaded): Dict => localJson(l.requests, l.deck, l.pages, { full: true });
