import { data } from "react-router";
import { z } from "zod";
import { transactionSchema } from "~/lib/payments/doku.server";
import { handleNotification } from "~/lib/payments/handle-notification.server";
import { isSignatureValid } from "~/lib/payments/signature.server";
import { configContext, dbContext } from "~/lib/server/context.server";
import {
  logError,
  logEvent,
  logValidation,
  logWarning,
} from "~/lib/server/log.server";
import type { Route } from "./+types/api.doku.notifications";

const answer = (status: number) => new Response(null, { status });

export function loader() {
  throw data(null, { status: 404 });
}

/** DOKU reports payments here. It tries again later unless the answer is 2xx. */
export async function action({ request, context }: Route.ActionArgs) {
  const { doku } = context.get(configContext);
  if (!doku) {
    logWarning("A DOKU notification came while the keys are not set");
    return answer(503);
  }

  const requestId = request.headers.get("Request-Id") ?? "";
  // The signature covers the exact bytes, so they are only parsed after it.
  const body = new Uint8Array(await request.arrayBuffer());
  const isValid = await isSignatureValid(
    doku.secretKey,
    {
      clientId: doku.clientId,
      requestId,
      timestamp: request.headers.get("Request-Timestamp") ?? "",
      target: new URL(request.url).pathname,
      body,
    },
    request.headers.get("Signature") ?? "",
  );
  if (!isValid || !requestId || requestId.length > 128) {
    logWarning("A DOKU notification was refused", {
      reason: isValid ? "requestId" : "signature",
    });
    return answer(401);
  }

  const payload = parseJson(new TextDecoder().decode(body));
  const parsed = transactionSchema.safeParse(payload);
  logValidation(parsed.success ? undefined : z.flattenError(parsed.error));
  if (!parsed.success) {
    logError("A DOKU notification has an unknown format", { requestId });
    return answer(400);
  }

  const fields = {
    requestId,
    invoiceNumber: parsed.data.order.invoice_number,
    status: parsed.data.transaction.status,
  };
  const result = await handleNotification(context.get(dbContext), {
    requestId,
    payload,
    transaction: parsed.data,
  });
  if (result === "handled") {
    logEvent("A DOKU notification was handled", fields);
    return answer(200);
  }
  logError("A DOKU notification was not handled", { ...fields, result });
  return answer(422);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
