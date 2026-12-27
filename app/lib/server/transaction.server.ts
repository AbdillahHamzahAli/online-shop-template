import type { Db } from "~/db/client.server";
import type { Tx } from "~/lib/catalog/lock-product.server";

const waiting = new WeakMap<Tx, (() => void)[]>();

/** `db.transaction`, which then runs what `onCommit` was given. */
export async function transact<T>(
  db: Db,
  run: (tx: Tx) => Promise<T>,
): Promise<T> {
  const callbacks: (() => void)[] = [];
  const result = await db.transaction((tx) => {
    waiting.set(tx, callbacks);
    return run(tx);
  });
  for (const callback of callbacks) callback();
  return result;
}

/**
 * Wait until the transaction is committed, so the log never tells of something
 * that was rolled back. Without `transact`, it runs right away.
 */
export function onCommit(tx: Tx, callback: () => void) {
  const callbacks = waiting.get(tx);
  if (callbacks) callbacks.push(callback);
  else callback();
}
