import type { EntryContext, HandleErrorFunction } from "react-router";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";
import { ErrorCodeContext, toErrorCode } from "~/lib/error-code";
import { logRequestError } from "~/lib/server/log.server";
import { getTrace } from "~/lib/server/trace.server";

/** Without this, React Router logs errors with everything in them. */
export const handleError: HandleErrorFunction = (error, { request }) => {
	// The visitor left, so nothing went wrong here.
	if (!request.signal.aborted) logRequestError(error, request);
};

export default async function handleRequest(
	request: Request,
	responseStatusCode: number,
	responseHeaders: Headers,
	routerContext: EntryContext,
) {
	let shellRendered = false;
	const userAgent = request.headers.get("user-agent");

	const trace = getTrace();
	const errorCode =
		trace && responseStatusCode >= 500 ? toErrorCode(trace.id) : undefined;

	const body = await renderToReadableStream(
		<ErrorCodeContext value={() => errorCode}>
			<ServerRouter context={routerContext} url={request.url} />
		</ErrorCodeContext>,
		{
			// The browser needs it to render the same page.
			bootstrapScriptContent:
				errorCode && `window.errorCode=${JSON.stringify(errorCode)}`,
			onError(error: unknown) {
				responseStatusCode = 500;
				// Log streaming rendering errors from inside the shell.  Don't log
				// errors encountered during initial shell rendering since they'll
				// reject and get logged in handleDocumentRequest.
				if (shellRendered) {
					logRequestError(error, request);
				}
			},
		},
	);
	shellRendered = true;

	// Ensure requests from bots and SPA Mode renders wait for all content to load before responding
	// https://react.dev/reference/react-dom/server/renderToPipeableStream#waiting-for-all-content-to-load-for-crawlers-and-static-generation
	if ((userAgent && isbot(userAgent)) || routerContext.isSpaMode) {
		await body.allReady;
	}

	responseHeaders.set("Content-Type", "text/html");
	return new Response(body, {
		headers: responseHeaders,
		status: responseStatusCode,
	});
}