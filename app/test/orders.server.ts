import type { Db } from "~/db/client.server";
import { order, orderItem, product, productVariant } from "~/db/schema";

let count = 0;

/** A product with one active variant in stock. */
export async function createTestVariant(
  db: Db,
  values: Partial<typeof productVariant.$inferInsert> = {},
) {
  const unique = `test-${++count}`;
  const [{ id: productId }] = await db
    .insert(product)
    .values({ name: unique, slug: unique, status: "active" })
    .returning();
  const [variant] = await db
    .insert(productVariant)
    .values({
      productId,
      sku: unique,
      price: 100_000,
      stock: 10,
      weightGrams: 500,
      ...values,
    })
    .returning();
  return variant;
}

/**
 * An unpaid order for two units of a new variant, as checkout leaves it: the
 * units are already taken from the stock, so 8 of 10 remain.
 */
export async function createTestOrder(
  db: Db,
  values: Partial<typeof order.$inferInsert> = {},
) {
  const quantity = 2;
  const variant = await createTestVariant(db, { stock: 10 - quantity });
  const subtotal = variant.price * quantity;
  const discount = values.discount ?? 0;
  const shippingCost = values.shippingCost ?? 20_000;
  const [created] = await db
    .insert(order)
    .values({
      orderNumber: `TEST${++count}`,
      customerEmail: "buyer@example.test",
      recipientName: "Budi",
      phone: "081234567890",
      street: "Jl. Contoh No. 1",
      subdistrict: "Gambir",
      district: "Gambir",
      city: "Jakarta Pusat",
      province: "DKI Jakarta",
      postalCode: "10110",
      destinationId: 17473,
      courier: "jne",
      courierService: "REG",
      weightGrams: variant.weightGrams * quantity,
      subtotal,
      shippingCost,
      total: subtotal - discount + shippingCost,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      ...values,
    })
    .returning();
  await db.insert(orderItem).values({
    orderId: created.id,
    variantId: variant.id,
    productName: "Test product",
    sku: variant.sku,
    unitPrice: variant.price,
    quantity,
  });
  return { order: created, variant };
}
