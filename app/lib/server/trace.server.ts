import { AsyncLocalStorage } from "node:async_hooks";

/** Who caused something. An admin is "unknown" until the session is checked. */
export type Actor =
  | { type: "guest" | "unknown" | "system" }
  | { type: "admin"; id: string };

type Trace = {
  /** The same in everything that one request or scheduled run logs. */
  id: string;
  actor: Actor;
  /** Where the answer sends the visitor, without IDs. */
  redirectTo?: string;
};

const traces = new AsyncLocalStorage<Trace>();

/** Give everything that is logged while `run` is busy the same new trace ID. */
export function withTrace<T>(actor: Actor, run: () => T): T {
  return traces.run({ id: crypto.randomUUID(), actor }, run);
}

export function getTrace(): Readonly<Trace> | undefined {
  return traces.getStore();
}

/** Say who it is, as soon as that is known. */
export function setActor(actor: Actor) {
  const trace = traces.getStore();
  if (trace) trace.actor = actor;
}

export function setRedirect(redirectTo: string) {
  const trace = traces.getStore();
  if (trace) trace.redirectTo = redirectTo;
}
