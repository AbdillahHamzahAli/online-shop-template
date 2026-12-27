import { asc, eq } from "drizzle-orm";
import type { Db } from "~/db/client.server";
import { order, orderItem, productImage } from "~/db/schema";

/**
 * An order with its items, for its own page. Names and prices are the copies
 * in the order; only the photos are those the product has now.
 */
export async function findOrder(db: Db, orderId: string) {
  const found = await db.query.order.findFirst({
    where: eq(order.id, orderId),
    with: {
      items: {
        orderBy: [asc(orderItem.productName), asc(orderItem.sku)],
        with: {
          // Null when the variant has been deleted since.
          variant: {
            columns: {},
            with: {
              product: {
                columns: {},
                with: {
                  images: {
                    columns: { r2Key: true, alt: true, variantId: true },
                    orderBy: [
                      asc(productImage.position),
                      asc(productImage.createdAt),
                    ],
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!found) return undefined;
  const items = found.items.map(({ variant, ...item }) => {
    const images = variant?.product.images ?? [];
    const image =
      images.find(({ variantId }) => variantId === item.variantId) ??
      images.at(0);
    return { ...item, image: image && { r2Key: image.r2Key, alt: image.alt } };
  });
  return { ...found, items };
}

export type OrderDetails = NonNullable<Awaited<ReturnType<typeof findOrder>>>;
