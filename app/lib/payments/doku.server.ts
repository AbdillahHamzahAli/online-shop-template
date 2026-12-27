import { z } from "zod";
import type { DokuConfig } from "~/lib/server/config.server";
import { logError } from "~/lib/server/log.server";
import { signRequest } from "./signature.server";
import { fromDokuDate } from "./wib";

const TIMEOUT_MS = 10_000;

/** What notifications and Check Status have in common. DOKU may add fields. */
export const transactionSchema = z.object({
  order: z.object({
    invoice_number: z.string(),
    // A number in most samples, a string or 20000.00 in others.
    amount: z.coerce.number(),
  }),
  transaction: z.object({ status: z.string() }),
  channel: z.object({ id: z.string() }).optional(),
});

const checkoutSchema = z.object({
  response: z.object({
    payment: z.object({
      url: z.url({ protocol: /^https?$/ }),
      expired_date: z.string().transform((value, context) => {
        const date = fromDokuDate(value);
        if (date) return date;
        context.addIssue("Not a DOKU date");
        return z.NEVER;
      }),
    }),
  }),
});

export type CheckoutPage = { url: string; expiresAt: Date };

/**
 * Create a payment page. Null when DOKU gave no page. Use a new `requestId` and
 * invoice number to try again: DOKU answers a repeat with 400 "REQUEST ID
 * ALREADY USED", also when the first answer got lost.
 */
export async function createCheckoutPage(
  config: DokuConfig,
  requestId: string,
  body: unknown,
): Promise<CheckoutPage | null> {
  const path = "/checkout/v1/payment";
  try {
    const response = await callDoku(config, path, requestId, body);
    // According to the documentation, 409 carries the answer to an earlier
    // request with the same ID. The sandbox answers 400 without it.
    if (!response.ok && response.status !== 409) {
      await logRefusal(response, { path, requestId });
      return null;
    }
    const { payment } = checkoutSchema.parse(await response.json()).response;
    return { url: payment.url, expiresAt: payment.expired_date };
  } catch (error) {
    logError("DOKU gave no usable answer", { path, requestId }, error);
    return null;
  }
}

export type PaymentCheck =
  | { status: "paid"; amount: number; channel?: string }
  | { status: "unpaid" }
  /** DOKU gave no usable answer, so nothing may be concluded. */
  | { status: "unknown" };

/** Ask DOKU for the state of a payment (Check Status API). */
export async function checkPayment(
  config: DokuConfig,
  invoiceNumber: string,
): Promise<PaymentCheck> {
  const path = `/orders/v1/status/${invoiceNumber}`;
  try {
    const response = await callDoku(config, path, crypto.randomUUID());
    if (!response.ok) {
      const message = await logRefusal(response, { path, invoiceNumber });
      // A 404 can also come from a proxy or a wrong address. Only DOKU itself
      // can tell that it does not know the invoice.
      return response.status === 404 && isDataNotFound(message)
        ? { status: "unpaid" }
        : { status: "unknown" };
    }
    const { order, transaction, channel } = transactionSchema.parse(
      await response.json(),
    );
    if (order.invoice_number !== invoiceNumber) return { status: "unknown" };
    return transaction.status === "SUCCESS"
      ? { status: "paid", amount: order.amount, channel: channel?.id }
      : { status: "unpaid" };
  } catch (error) {
    logError("DOKU gave no usable answer", { path, invoiceNumber }, error);
    return { status: "unknown" };
  }
}

const notFoundSchema = z.object({
  error: z.object({ code: z.literal("data_not_found") }),
});

function isDataNotFound(message: string) {
  try {
    return notFoundSchema.safeParse(JSON.parse(message)).success;
  } catch {
    return false;
  }
}

/** Send a signed request: POST with a body, GET without. */
async function callDoku(
  config: DokuConfig,
  path: string,
  requestId: string,
  json?: unknown,
) {
  const url = new URL(config.baseUrl.replace(/\/+$/, "") + path);
  const body =
    json === undefined
      ? undefined
      : new TextEncoder().encode(JSON.stringify(json));
  // DOKU does not accept milliseconds.
  const timestamp = `${new Date().toISOString().slice(0, 19)}Z`;
  const signature = await signRequest(config.secretKey, {
    clientId: config.clientId,
    requestId,
    timestamp,
    target: url.pathname,
    body,
  });
  return fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      "Client-Id": config.clientId,
      "Request-Id": requestId,
      "Request-Timestamp": timestamp,
      Signature: signature,
      ...(body && { "Content-Type": "application/json" }),
    },
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function logRefusal(response: Response, fields: Record<string, string>) {
  const message = await response.text();
  logError("DOKU refused a request", {
    ...fields,
    status: response.status,
    answer: message.slice(0, 500),
  });
  return message;
}
