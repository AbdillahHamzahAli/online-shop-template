import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { Db } from "~/db/client.server";
import {
  order,
  orderItem,
  orderStatus,
  payment,
  refund,
} from "~/db/schema";
import { contains } from "~/lib/catalog/contains.server";
import type { Tx } from "~/lib/catalog/lock-product.server";

const PAGE_SIZE = 20;

/** Reads the URL of the order list. Anything invalid counts as not set. */
export const orderFilters = z.object({
  q: z.string().trim().catch(""),
  /** A status, or one of the two lists of work to do. */
  status: z
    .enum([...orderStatus.enumValues, "to_ship", "needs_refund"])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export type OrderFilters = z.output<typeof orderFilters>;

const toShip = inArray(order.status, ["paid", "processing"]);

/** Money of this order that was not reserved for any refund yet. */
export function hasUnrefundedPayment(db: Db | Tx): SQL {
  return exists(
    db
      .select({ id: payment.id })
      .from(payment)
      .where(
        and(
          eq(payment.orderId, order.id),
          eq(payment.status, "paid"),
          lt(payment.refundedAmount, payment.amount),
        ),
      ),
  );
}

/** A refund of this order that an admin still has to carry out. */
export function hasPendingRefund(db: Db | Tx): SQL {
  return exists(
    db
      .select({ id: refund.id })
      .from(refund)
      .innerJoin(payment, eq(payment.id, refund.paymentId))
      .where(and(eq(payment.orderId, order.id), eq(refund.status, "pending"))),
  );
}

/** Money that has to go back to the shopper. */
function needsRefund(db: Db): SQL {
  return sql`(${or(
    hasPendingRefund(db),
    and(
      // `refunded` too: a second payment can arrive after the refund.
      inArray(order.status, ["cancelled", "expired", "refunded"]),
      hasUnrefundedPayment(db),
    ),
  )})`;
}

/** One page of orders, newest first. A page past the end gives the last page. */
export async function listOrders(db: Db, filters: OrderFilters) {
  const where = matches(db, filters);
  const total = await db.$count(order, where);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pageCount);

  const orders = await db.query.order.findMany({
    columns: {
      id: true,
      orderNumber: true,
      status: true,
      recipientName: true,
      customerEmail: true,
      total: true,
      createdAt: true,
    },
    where,
    orderBy: [desc(order.createdAt), desc(order.id)],
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const ids = orders.map(({ id }) => id);
  const owed = await db
    .select({ id: order.id })
    .from(order)
    .where(and(inArray(order.id, ids), needsRefund(db)));
  const owedIds = new Set(owed.map(({ id }) => id));
  return {
    orders: orders.map((row) => ({ ...row, needsRefund: owedIds.has(row.id) })),
    total,
    page,
    pageCount,
  };
}

export type OrderListItem = Awaited<
  ReturnType<typeof listOrders>
>["orders"][number];

function matches(db: Db, { q, status }: OrderFilters): SQL | undefined {
  const search = q
    ? or(
        contains(order.orderNumber, q),
        contains(order.customerEmail, q),
        contains(order.trackingNumber, q),
      )
    : undefined;
  return and(search, status && statusCondition(db, status));
}

function statusCondition(
  db: Db,
  status: NonNullable<OrderFilters["status"]>,
): SQL {
  if (status === "to_ship") return toShip;
  if (status === "needs_refund") return needsRefund(db);
  return eq(order.status, status);
}

/** Counts of the work that is waiting, for the dashboard. */
export async function getOrderCounts(db: Db) {
  const [ship, refunds] = await Promise.all([
    db.$count(order, toShip),
    db.$count(order, needsRefund(db)),
  ]);
  return { toShip: ship, toRefund: refunds };
}

/** Everything the page of one order shows. */
export async function findAdminOrder(db: Db, orderId: string) {
  const row = await db.query.order.findFirst({
    where: eq(order.id, orderId),
    with: {
      items: { orderBy: [asc(orderItem.productName), asc(orderItem.sku)] },
      payments: {
        columns: {
          id: true,
          invoiceNumber: true,
          status: true,
          amount: true,
          refundedAmount: true,
          channel: true,
          paidAt: true,
        },
        orderBy: [asc(payment.createdAt)],
        with: {
          refunds: {
            orderBy: [asc(refund.createdAt)],
            with: { admin: { columns: { name: true } } },
          },
        },
      },
    },
  });
  if (!row) return undefined;
  const owed = await db.$count(
    order,
    and(eq(order.id, orderId), needsRefund(db)),
  );
  return {
    ...row,
    needsRefund: owed > 0,
    payments: row.payments.map((paid) => ({
      ...paid,
      refunds: paid.refunds.map(describeRefund),
    })),
  };
}

export type AdminOrder = NonNullable<
  Awaited<ReturnType<typeof findAdminOrder>>
>;
export type AdminPayment = AdminOrder["payments"][number];
export type AdminRefund = AdminPayment["refunds"][number];

type RefundRow = typeof refund.$inferSelect & {
  admin: { name: string } | null;
};

/** The full account number only leaves the server while it has to be copied. */
function describeRefund(row: RefundRow) {
  const { id, method, status, amount, reason, reference } = row;
  const number = row.bankAccountNumber;
  return {
    id,
    method,
    status,
    amount,
    reason,
    reference,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    createdBy: row.admin?.name,
    account: number
      ? {
          bank: row.bankName,
          holder: row.bankAccountName,
          maskedNumber: `•••• ${number.slice(-4)}`,
          number: status === "pending" ? number : null,
        }
      : null,
  };
}
