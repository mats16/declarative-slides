// Node の公開入口と、ファイルの asset を読む経路を通す。
import assert from "node:assert/strict";
import { lint, loadDeck, presentationOf } from "od-slides";
const deck = await loadDeck(new URL("../fixtures/samples/cover.json", import.meta.url).pathname, { copyright: "Node smoke", run: "node" });
assert.ok(JSON.stringify(deck.requests).includes("Node smoke"));
assert.ok((await lint(presentationOf(deck), { copyright: "Node smoke" })).every((d) => d.rule && d.layer));
console.log("Node library smoke ok");
