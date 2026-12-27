import { useContext, useMemo } from "react";
import { ErrorCodeContext } from "~/lib/error-code";

/**
 * What a visitor can tell the store, to find the failed request in the log.
 * Shows nothing when the server did not fail.
 */
export function ErrorCode({ error }: { error: unknown }) {
  const readCode = useContext(ErrorCodeContext);
  // Kept as long as this error is shown, whatever is loaded meanwhile.
  const code = useMemo(readCode, [readCode, error]);
  if (!code) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Error code: <span className="font-mono select-all">{code}</span>
    </p>
  );
}
