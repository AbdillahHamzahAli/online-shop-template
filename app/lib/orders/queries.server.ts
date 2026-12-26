import { asc, eq } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, orderItem } from "~/db/schema";

/** An order with its items, for its own page. */
export function findOrder(db: Db, orderId: string) {
  return db.query.order.findFirst({
    where: eq(order.id, orderId),
    with: { items: { orderBy: [asc(orderItem.productName), asc(orderItem.sku)] } },
  });
}

export type OrderDetails = NonNullable<Awaited<ReturnType<typeof findOrder>>>;
