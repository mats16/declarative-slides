// Node の公開入口と、ファイルの asset を読む経路を通す。
import assert from "node:assert/strict";
import { loadDeck } from "od-slides";
const deck = await loadDeck(new URL("../fixtures/samples/cover.json", import.meta.url).pathname, { copyright: "Node smoke", run: "node" });
assert.ok(JSON.stringify(deck.requests).includes("Node smoke"));
console.log("Node library smoke ok");
