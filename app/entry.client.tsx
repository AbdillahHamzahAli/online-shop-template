import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import { ErrorCodeContext, watchErrorCodes } from "~/lib/error-code";
import { reportBrowserError } from "~/lib/report-browser-error";

// Errors outside React, such as in an event handler.
window.addEventListener("error", ({ error }) => reportBrowserError(error));
window.addEventListener("unhandledrejection", ({ reason }) =>
  reportBrowserError(reason),
);

watchErrorCodes();
const readErrorCode = () => window.errorCode;

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <ErrorCodeContext value={readErrorCode}>
        <HydratedRouter
          onError={(error) => {
            console.error(error);
            reportBrowserError(error);
          }}
        />
      </ErrorCodeContext>
    </StrictMode>,
  );
});
