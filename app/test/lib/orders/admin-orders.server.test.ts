import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "~/db/client.server";
import { order, payment, refund } from "~/db/schema";
import {
  findAdminOrder,
  getOrderCounts,
  listOrders,
  orderFilters,
} from "~/lib/orders/admin-orders.server";
import { createTestDb } from "~/test/db.server";
import { createTestOrder } from "~/test/orders.server";

let db: Db;
let count = 0;

beforeAll(async () => {
  db = await createTestDb();
});

beforeEach(async () => {
  await db.delete(refund);
  await db.delete(payment);
  await db.delete(order);
});

async function addOrder(
  orderNumber: string,
  values: Partial<typeof order.$inferInsert> = {},
) {
  const created = await createTestOrder(db, { orderNumber, ...values });
  return created.order.id;
}

async function addPayment(orderId: string, refundedAmount = 0) {
  const unique = `LIST${++count}`;
  const [row] = await db
    .insert(payment)
    .values({
      orderId,
      invoiceNumber: unique,
      requestId: unique,
      status: "paid",
      amount: 220_000,
      refundedAmount,
    })
    .returning();
  return row.id;
}

async function addRefund(
  paymentId: string,
  status: "pending" | "succeeded" | "failed",
) {
  await db.insert(refund).values({
    paymentId,
    requestId: `LIST${++count}`,
    method: "bank_transfer",
    status,
    amount: 220_000,
    reason: "Out of stock",
    bankName: "BCA",
    bankAccountNumber: "1234567890",
    bankAccountName: "Budi",
  });
}

/** List orders the way the page does, from a query string. */
function list(search = "") {
  const params = Object.fromEntries(new URLSearchParams(search));
  return listOrders(db, orderFilters.parse(params));
}

async function listed(search: string) {
  const { orders } = await list(search);
  return orders.map(({ orderNumber }) => orderNumber).sort();
}

describe("listOrders", () => {
  it("searches number, email, and tracking number, ignoring case", async () => {
    await addOrder("TKO1", { customerEmail: "ani@example.test" });
    await addOrder("TKO2", { trackingNumber: "JX_99" });
    expect(await listed("q=tko")).toEqual(["TKO1", "TKO2"]);
    expect(await listed("q=ANI%40")).toEqual(["TKO1"]);
    expect(await listed("q=+jx_9+")).toEqual(["TKO2"]);
    expect(await listed("q=jx-9")).toEqual([]);
  });

  it("filters by status", async () => {
    await addOrder("PAID", { status: "paid" });
    await addOrder("PROCESSING", { status: "processing" });
    await addOrder("SHIPPED", { status: "shipped" });
    expect(await listed("status=shipped")).toEqual(["SHIPPED"]);
    expect(await listed("status=to_ship")).toEqual(["PAID", "PROCESSING"]);
    expect(await listed("status=to_ship&q=proc")).toEqual(["PROCESSING"]);
    expect(await listed("status=unknown&page=-1")).toHaveLength(3);
  });

  it("finds the orders whose money has to go back", async () => {
    const add = async (
      orderNumber: string,
      status: (typeof order.$inferInsert)["status"],
      refundedAmount?: number,
    ) => addPayment(await addOrder(orderNumber, { status }), refundedAmount);

    await add("CANCELLED", "cancelled");
    await add("EXPIRED", "expired", 100_000);
    await add("LATE", "refunded");
    await addRefund(await add("SENDING", "cancelled", 220_000), "pending");
    await addRefund(await add("PARTIAL", "shipped", 220_000), "pending");
    // Nothing to do for these.
    await add("SHIPPED", "shipped");
    await add("TO-CANCEL", "paid");
    await addRefund(await add("DONE", "refunded", 220_000), "succeeded");
    await addOrder("UNPAID", { status: "expired" });

    const owed = ["CANCELLED", "EXPIRED", "LATE", "PARTIAL", "SENDING"];
    expect(await listed("status=needs_refund")).toEqual(owed);
    const { orders } = await list();
    expect(
      orders
        .filter(({ needsRefund }) => needsRefund)
        .map(({ orderNumber }) => orderNumber)
        .sort(),
    ).toEqual(owed);
    expect(await getOrderCounts(db)).toEqual({ toShip: 1, toRefund: 5 });
  });

  it("splits orders over pages, newest first", async () => {
    for (let i = 0; i < 21; i++) {
      await addOrder(`P${i}`, { createdAt: new Date(2026, 0, i + 1) });
    }
    const first = await list();
    expect(first).toMatchObject({ total: 21, page: 1, pageCount: 2 });
    expect(first.orders).toHaveLength(20);
    expect(first.orders[0].orderNumber).toBe("P20");
    const last = await list("page=2");
    expect(last.orders.map(({ orderNumber }) => orderNumber)).toEqual(["P0"]);
    expect(await list("page=99")).toEqual(last);
    expect(await list("q=nothing")).toMatchObject({ orders: [], page: 1 });
  });
});

describe("findAdminOrder", () => {
  it("shows the full account number only while money has to be sent", async () => {
    const orderId = await addOrder("TKO1", { status: "cancelled" });
    const paymentId = await addPayment(orderId, 220_000);
    await addRefund(paymentId, "failed");
    await addRefund(paymentId, "pending");
    const found = await findAdminOrder(db, orderId);
    expect(found).toMatchObject({ needsRefund: true, items: [{ quantity: 2 }] });
    const accounts = found?.payments[0].refunds.map(({ account }) => account);
    expect(accounts).toMatchObject([
      { maskedNumber: "•••• 7890", number: null },
      { maskedNumber: "•••• 7890", number: "1234567890" },
    ]);
  });

  it("finds nothing for an unknown ID", async () => {
    expect(await findAdminOrder(db, crypto.randomUUID())).toBeUndefined();
  });
});
