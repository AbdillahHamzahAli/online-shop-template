import { useEffect, useEffectEvent } from "react";
import { useFetcher } from "react-router";
import { toast } from "~/components/ui/toast";
import type { ActionResult } from "~/lib/form";

/** A fetcher that shows a toast and calls `onSuccess` when its action succeeds. */
export function useActionFetcher(onSuccess?: () => void) {
  const fetcher = useFetcher<ActionResult>();
  const { data, state } = fetcher;

  const handleResult = useEffectEvent((result: ActionResult | undefined) => {
    if (!result?.ok) return;
    toast.add({ title: result.message, type: "success" });
    onSuccess?.();
  });
  useEffect(() => handleResult(data), [data]);

  const failure = data?.ok === false ? data : undefined;
  return {
    Form: fetcher.Form,
    pending: state !== "idle",
    formError: failure?.formError,
    fieldErrors: failure?.fieldErrors ?? {},
  };
}
