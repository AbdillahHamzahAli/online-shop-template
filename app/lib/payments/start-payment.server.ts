import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, payment } from "~/db/schema";
import { lockOrder } from "~/lib/orders/move-order.server";
import type { Config, DokuConfig } from "~/lib/server/config.server";
import { logEvent } from "~/lib/server/log.server";
import { createCheckoutPage } from "./doku.server";

const MINUTE_MS = 60_000;
/**
 * A payment without a page after this time was abandoned: requests to DOKU give
 * up sooner.
 */
const REQUEST_MS = 15_000;
/** Requests to DOKU for one click, when an answer is missing or unusable. */
const MAX_REQUESTS = 2;
/** How long one click may take, and how often it looks for a page meanwhile. */
const MAX_WAIT_MS = 25_000;
const POLL_MS = 250;

type Order = typeof order.$inferSelect;
type Payment = typeof payment.$inferSelect;

export type StartResult =
  | { ok: true; url: string }
  /**
   * - `closed`: the order is not waiting for payment (any more).
   * - `timeUp`: the order is about to expire.
   * - `unavailable`: DOKU gave no page; trying again is safe.
   */
  | { ok: false; reason: "missing" | "closed" | "timeUp" | "unavailable" };

/**
 * Find or create the payment page of an unpaid order.
 *
 * DOKU refuses a Request-Id it has seen, without repeating its answer. So only
 * the click that created a payment sends its request, and other clicks wait for
 * that page. When the answer gets lost, a new payment replaces the old one.
 * Nobody saw the lost page, and money for it would still be settled.
 */
export async function startPayment(
  db: Db,
  config: Pick<Config, "storeUrl"> & { doku: DokuConfig },
  orderId: string,
): Promise<StartResult> {
  const giveUpAt = Date.now() + MAX_WAIT_MS;
  let requests = 0;
  while (requests < MAX_REQUESTS && Date.now() < giveUpAt) {
    const open = await openPayment(db, orderId);
    if (!open.payment) return { ok: false, reason: open.reason };
    const { id, requestId, checkoutUrl } = open.payment;
    if (checkoutUrl) return { ok: true, url: checkoutUrl };
    if (!open.isNew) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      continue;
    }

    // Outside the transaction, so a slow answer does not keep the order locked.
    requests++;
    const page = await createCheckoutPage(
      config.doku,
      requestId,
      checkoutBody(config.storeUrl, open.order, open.payment),
    );
    const saved = await db
      .update(payment)
      .set(
        page
          ? { checkoutUrl: page.url, expiresAt: page.expiresAt }
          : { status: "cancelled" },
      )
      .where(
        and(
          eq(payment.id, id),
          eq(payment.status, "pending"),
          isNull(payment.checkoutUrl),
        ),
      )
      .returning({ id: payment.id });
    if (page && saved.length > 0) {
      logEvent("A payment page was opened", {
        orderNumber: open.order.orderNumber,
        paymentId: id,
        invoiceNumber: open.payment.invoiceNumber,
        amount: open.payment.amount,
      });
      return { ok: true, url: page.url };
    }
    // No page, or the payment was closed meanwhile: look at the order again.
  }
  return { ok: false, reason: "unavailable" };
}

type OpenPayment =
  | {
      order: Order;
      payment: Payment;
      /** Whether this call created it, and so has to request its page. */
      isNew: boolean;
    }
  | { payment?: undefined; reason: "missing" | "closed" | "timeUp" };

/** The pending payment of the order, or a new one. */
function openPayment(db: Db, orderId: string): Promise<OpenPayment> {
  return db.transaction(async (tx) => {
    const locked = await lockOrder(tx, orderId);
    if (!locked) return { reason: "missing" };
    if (locked.status !== "pending_payment") return { reason: "closed" };
    const now = Date.now();
    if (locked.expiresAt.getTime() - now < MINUTE_MS) {
      return { reason: "timeUp" };
    }
    const [current] = await tx
      .select()
      .from(order)
      .where(eq(order.id, orderId));

    const [pending] = await tx
      .select()
      .from(payment)
      .where(and(eq(payment.orderId, orderId), eq(payment.status, "pending")));
    if (pending) {
      const isUsable = pending.checkoutUrl
        ? pending.expiresAt !== null && pending.expiresAt.getTime() > now
        : now - pending.createdAt.getTime() < REQUEST_MS;
      if (isUsable) return { order: current, payment: pending, isNew: false };
      // A payment that still arrives for it is settled all the same.
      await tx
        .update(payment)
        .set({ status: pending.checkoutUrl ? "expired" : "cancelled" })
        .where(eq(payment.id, pending.id));
    }

    const [created] = await tx
      .insert(payment)
      .values({
        orderId,
        invoiceNumber: createInvoiceNumber(current.orderNumber),
        requestId: crypto.randomUUID(),
        amount: current.total,
        // Set here because the length of the page is counted from it.
        createdAt: new Date(now),
      })
      .returning();
    return { order: current, payment: created, isNew: true };
  });
}

/** Starts with the order number, so it can be recognized in DOKU's reports. */
function createInvoiceNumber(orderNumber: string) {
  const unique = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  const readable = orderNumber.replace(/[^A-Za-z0-9]/g, "").slice(0, 20);
  return `${readable}${unique}`.toUpperCase();
}

function checkoutBody(storeUrl: string, order: Order, payment: Payment) {
  const { orderNumber, recipientName, customerEmail, phone } = order;
  // Some payment methods refuse symbols in names.
  const plain = (text: string) =>
    text
      .replace(/[^\p{L}\p{N} ]/gu, " ")
      .replace(/ +/g, " ")
      .trim();
  return {
    order: {
      amount: payment.amount,
      invoice_number: payment.invoiceNumber,
      currency: "IDR",
      callback_url: `${storeUrl}/orders/${order.id}`,
      language: "EN",
      auto_redirect: true,
      // One line for the whole order: it always matches the amount, whatever
      // the discount and shipping costs are.
      line_items: [
        {
          id: payment.invoiceNumber,
          name: `Order ${plain(orderNumber)}`,
          quantity: 1,
          price: payment.amount,
        },
      ],
    },
    payment: {
      // Rounded down, so the page never outlives the order.
      payment_due_date: Math.floor(
        (order.expiresAt.getTime() - payment.createdAt.getTime()) / MINUTE_MS,
      ),
    },
    customer: {
      name: plain(recipientName).slice(0, 255) || undefined,
      email: customerEmail.length <= 128 ? customerEmail : undefined,
      phone: phone.replace(/\D/g, "").replace(/^0/, "62"),
      country: "ID",
    },
    additional_info: {
      // Must have the same path as the notification URL in DOKU's dashboard.
      override_notification_url: `${storeUrl}/api/doku/notifications`,
    },
  };
}
