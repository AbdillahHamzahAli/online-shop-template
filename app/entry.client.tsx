import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";
import { reportBrowserError } from "~/lib/report-browser-error";

// Errors outside React, such as in an event handler.
window.addEventListener("error", ({ error }) => reportBrowserError(error));
window.addEventListener("unhandledrejection", ({ reason }) =>
  reportBrowserError(reason),
);

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter
        onError={(error) => {
          console.error(error);
          reportBrowserError(error);
        }}
      />
    </StrictMode>,
  );
});
