// テーマ・字幅・asset の共有設定を、段落を先読みしてから組み終わるまで別のコンパイルに渡さない。
import { AsyncLocalStorage } from "node:async_hooks";
const active = new AsyncLocalStorage<boolean>();
let tail: Promise<unknown> = Promise.resolve();
export function compile<T>(run: () => Promise<T>): Promise<T> {
  // template の内側から specimen を呼ぶときは、すでに同じ処理が設定を占有している。
  if (active.getStore()) return run();
  const next = tail.then(() => active.run(true, run));
  tail = next.catch(() => undefined);
  return next;
}
