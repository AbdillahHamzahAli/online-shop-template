// Stand-in for DOKU Checkout, for development without keys:
//   bun run fake:doku [port]
// Set in .env before starting it, with the same port. The keys can be anything,
// but the store and this script must read the same ones:
//   DOKU_CLIENT_ID=fake-client
//   DOKU_SECRET_KEY=fake-secret
//   DOKU_BASE_URL=http://127.0.0.1:54500
//
// It signs and checks requests on its own, without code from the store, so a
// mistake in the store's signatures shows up here. Payments are kept in memory.
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { text } from "node:stream/consumers";

const port = Number(process.argv[2] ?? 54500);
const clientId = process.env.DOKU_CLIENT_ID;
const secretKey = process.env.DOKU_SECRET_KEY;
if (!clientId || !secretKey) {
  console.error("Set DOKU_CLIENT_ID and DOKU_SECRET_KEY in .env first.");
  process.exit(1);
}

type Page = {
  token: string;
  requestId: string;
  invoiceNumber: string;
  amount: number;
  callbackUrl: string;
  notificationUrl: string;
  createdAt: Date;
  expiresAt: Date;
  /** The last attempt to pay; FAILED can still become SUCCESS. */
  attempt?: { status: "SUCCESS" | "FAILED"; channel: string; date: Date };
};
const pages: Page[] = [];

const channels: Record<string, { service: string; acquirer: string }> = {
  VIRTUAL_ACCOUNT_BCA: { service: "VIRTUAL_ACCOUNT", acquirer: "BCA" },
  ONLINE_TO_OFFLINE_ALFA: { service: "ONLINE_TO_OFFLINE", acquirer: "ALFA" },
  QRIS_DOKU: { service: "QRIS", acquirer: "DOKU" },
  CREDIT_CARD: { service: "CREDIT_CARD", acquirer: "BANK_MANDIRI" },
};

/** ISO 8601 in UTC without milliseconds, as DOKU writes it. */
const isoSeconds = (date: Date) => `${date.toISOString().slice(0, 19)}Z`;
/** yyyyMMddHHmmss in WIB (UTC+7). */
const wibDigits = (date: Date) =>
  new Date(date.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace(/\D/g, "");

function sign(requestId: string, timestamp: string, target: string, body?: string) {
  const lines = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${timestamp}`,
    `Request-Target:${target}`,
  ];
  if (body !== undefined) {
    lines.push(`Digest:${createHash("sha256").update(body).digest("base64")}`);
  }
  const hmac = createHmac("sha256", secretKey!).update(lines.join("\n"));
  return `HMACSHA256=${hmac.digest("base64")}`;
}

type Answer = { code: number; body: unknown };
const fail = (code: number, ...messages: string[]): Answer => ({
  code,
  body: { error_messages: messages },
});

function checkHeaders(
  headers: IncomingHttpHeaders,
  target: string,
  body?: string,
): Answer | undefined {
  const requestId = String(headers["request-id"] ?? "");
  const timestamp = String(headers["request-timestamp"] ?? "");
  if (headers["client-id"] !== clientId) return fail(400, "Invalid Client-Id");
  if (!requestId || requestId.length > 128) return fail(400, "Invalid Request-Id");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(timestamp)) {
    return fail(400, "Invalid Request-Timestamp");
  }
  if (headers.signature !== sign(requestId, timestamp, target, body)) {
    return fail(401, "Invalid Header Signature");
  }
}

function createPage(requestId: string, requestBody: string): Answer {
  // As the sandbox does it. The documentation promises 409 with the original
  // response instead.
  if (pages.some((page) => page.requestId === requestId)) {
    return { code: 400, body: { message: ["REQUEST ID ALREADY USED"] } };
  }

  const { order, payment, additional_info } = JSON.parse(requestBody);
  const errors: string[] = [];
  if (!/^[A-Za-z0-9]{1,30}$/.test(order?.invoice_number ?? "")) {
    errors.push("order.invoice_number must be 1 to 30 letters and digits");
  }
  if (!Number.isInteger(order?.amount) || order.amount < 1) {
    errors.push("order.amount must greater than 0");
  }
  const minutes = payment?.payment_due_date ?? 60;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 999_999) {
    errors.push("payment.payment_due_date is invalid");
  }
  if (order?.line_items) {
    const sum = order.line_items.reduce(
      (total: number, item: { price: number; quantity: number }) =>
        total + item.price * item.quantity,
      0,
    );
    if (sum !== order.amount) errors.push("order.line_items must match amount");
  }
  if (pages.some((page) => page.invoiceNumber === order?.invoice_number)) {
    errors.push("order.invoice_number was already used");
  }
  if (errors.length > 0) return fail(400, ...errors);

  const token = randomUUID().replaceAll("-", "");
  const expiresAt = new Date(Date.now() + minutes * 60_000);
  const response = {
    message: ["SUCCESS"],
    response: {
      order: { ...order, amount: String(order.amount), session_id: token },
      payment: {
        payment_due_date: minutes,
        token_id: token,
        url: `http://127.0.0.1:${port}/checkout-link-v2/${token}`,
        expired_date: wibDigits(expiresAt),
      },
    },
  };
  pages.push({
    token,
    requestId,
    invoiceNumber: order.invoice_number,
    amount: order.amount,
    callbackUrl: order.callback_url ?? "",
    notificationUrl: additional_info?.override_notification_url ?? "",
    createdAt: new Date(),
    expiresAt,
  });
  return { code: 200, body: response };
}

/** The body of a notification, which Check Status answers with as well. */
function describe(page: Page, attempt: NonNullable<Page["attempt"]>) {
  const { service, acquirer } = channels[attempt.channel];
  return {
    order: { invoice_number: page.invoiceNumber, amount: page.amount },
    transaction: {
      status: attempt.status,
      date: isoSeconds(attempt.date),
      original_request_id: page.requestId,
    },
    service: { id: service },
    acquirer: { id: acquirer },
    channel: { id: attempt.channel },
  };
}

function checkStatus(id: string): Answer {
  const page = pages.find((p) => p.invoiceNumber === id || p.requestId === id);
  if (!page) {
    const message = "Invoice Number or Req ID not found";
    const error = { code: "data_not_found", type: "not_found", message };
    return { code: 404, body: { error } };
  }
  if (page.attempt) return { code: 200, body: describe(page, page.attempt) };
  return {
    code: 200,
    body: {
      order: {
        invoice_number: page.invoiceNumber,
        amount: page.amount,
        status:
          page.expiresAt > new Date() ? "ORDER_GENERATED" : "ORDER_EXPIRED",
      },
      transaction: {
        status: "PENDING",
        date: isoSeconds(page.createdAt),
        original_request_id: page.requestId,
      },
      service: { id: "" },
      acquirer: { id: "" },
      channel: { id: "" },
    },
  };
}

async function notify(page: Page, times: number) {
  if (!page.attempt) return;
  if (!page.notificationUrl) {
    console.log(`${page.invoiceNumber}: no override_notification_url to notify`);
    return;
  }
  const body = JSON.stringify(describe(page, page.attempt));
  const requestId = randomUUID();
  const timestamp = isoSeconds(new Date());
  const target = new URL(page.notificationUrl).pathname;
  const send = async () => {
    try {
      const { status } = await fetch(page.notificationUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Client-Id": clientId!,
          "Request-Id": requestId,
          "Request-Timestamp": timestamp,
          Signature: sign(requestId, timestamp, target, body),
        },
        body,
      });
      console.log(`${page.invoiceNumber}: notification answered with ${status}`);
    } catch (error) {
      console.log(`${page.invoiceNumber}: notification failed: ${error}`);
    }
  };
  await Promise.all(Array.from({ length: times }, send));
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function pageHtml(page: Page) {
  const isPaid = page.attempt?.status === "SUCCESS";
  const isOpen = !isPaid && page.expiresAt > new Date();
  const status = isPaid ? "Paid" : isOpen ? "Waiting for payment" : "Expired";
  const options = Object.keys(channels).map((id) => `<option>${id}</option>`);
  const form = `<form method="post">
    <p><label>Method <select name="channel">${options.join("")}</select></label></p>
    <p><button name="action" value="pay">Pay</button></p>
    <p><button name="action" value="fail">Fail (FAILED is sent, page stays open)</button></p>
    <p><button name="action" value="twice">Pay, notification sent twice at once</button></p>
    <p><button name="action" value="silent">Pay, notification gets lost</button></p>
  </form>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width">
  <title>Fake DOKU Checkout</title>
  <body style="font:1rem/1.5 sans-serif;max-width:30rem;margin:2rem auto;padding:0 1rem">
  <h1>Fake DOKU Checkout</h1>
  <p>Invoice ${escapeHtml(page.invoiceNumber)}<br>
  Rp ${page.amount.toLocaleString("id-ID")}<br>
  Open until ${escapeHtml(page.expiresAt.toString())}</p>
  <p role="status"><strong>${status}</strong>${
    page.attempt?.status === "FAILED" ? " (last attempt failed)" : ""
  }</p>
  ${isOpen ? form : ""}
  ${
    /^https?:/.test(page.callbackUrl)
      ? `<p><a href="${escapeHtml(page.callbackUrl)}">Back to merchant</a></p>`
      : ""
  }`;
}

createServer(async (request, response) => {
  const { method, headers } = request;
  const target = new URL(request.url ?? "/", "http://localhost").pathname;
  const body = await text(request);
  const json = ({ code, body }: Answer) => {
    console.log(`${method} ${target} ${code}`);
    response.writeHead(code, { "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  };

  if (method === "POST" && target === "/checkout/v1/payment") {
    const refused = checkHeaders(headers, target, body);
    if (refused) return json(refused);
    try {
      return json(createPage(String(headers["request-id"]), body));
    } catch {
      return json(fail(400, "Invalid JSON"));
    }
  }

  const [, invoice] = target.match(/^\/orders\/v1\/status\/([^/]+)$/) ?? [];
  if (method === "GET" && invoice) {
    return json(checkHeaders(headers, target) ?? checkStatus(invoice));
  }

  const [, token] = target.match(/^\/checkout-link-v2\/([^/]+)$/) ?? [];
  const page = pages.find((p) => p.token === token);
  if (!page) return json(fail(404, "Not Found"));

  if (method === "POST") {
    const form = new URLSearchParams(body);
    const action = form.get("action");
    const channel = form.get("channel") ?? "";
    const isOpen =
      page.attempt?.status !== "SUCCESS" && page.expiresAt > new Date();
    if (isOpen && channel in channels) {
      const status = action === "fail" ? "FAILED" : "SUCCESS";
      page.attempt = { status, channel, date: new Date() };
      if (action !== "silent") await notify(page, action === "twice" ? 2 : 1);
    }
    const isPaid = page.attempt?.status === "SUCCESS";
    const next = isPaid && page.callbackUrl ? page.callbackUrl : target;
    response.writeHead(303, { Location: next });
    return response.end();
  }
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(pageHtml(page));
}).listen(port, "127.0.0.1", () => {
  console.log(`Fake DOKU on http://127.0.0.1:${port}`);
});
