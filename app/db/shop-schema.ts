import { relations, sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  boolean,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

const id = () => uuid("id").primaryKey().defaultRandom();
/** All money is stored as whole rupiah, without decimals. */
const rupiah = (name: string) => bigint(name, { mode: "number" });
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const timestamps = () => ({
  createdAt: timestamptz("created_at").defaultNow().notNull(),
  updatedAt: timestamptz("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
const addressColumns = () => ({
  recipientName: text("recipient_name").notNull(),
  phone: varchar("phone", { length: 16 }).notNull(),
  street: text("street").notNull(),
  /** Village (kelurahan), the level at which couriers set their rates. */
  subdistrict: text("subdistrict").notNull(),
  district: text("district").notNull(),
  city: text("city").notNull(),
  province: text("province").notNull(),
  postalCode: varchar("postal_code", { length: 5 }).notNull(),
  /** RajaOngkir ID of the subdistrict, used to calculate shipping costs. */
  destinationId: integer("destination_id").notNull(),
});

export const productStatus = pgEnum("product_status", [
  "draft",
  "active",
  "archived",
]);
export const orderStatus = pgEnum("order_status", [
  "pending_payment",
  "paid",
  "processing",
  "shipped",
  "completed",
  "cancelled",
  "expired",
  "refunded",
]);
// No "failed" status: DOKU Checkout lets buyers retry with another method,
// so FAILED notifications must be ignored.
export const paymentStatus = pgEnum("payment_status", [
  "pending",
  "paid",
  "expired",
  "cancelled",
]);

export const voucherType = pgEnum("voucher_type", ["percentage", "fixed"]);
export const refundMethod = pgEnum("refund_method", [
  /** Through DOKU, back to the original payment method. */
  "online",
  /** To a bank account, e.g. for Virtual Account and convenience store. */
  "bank_transfer",
]);
export const refundStatus = pgEnum("refund_status", [
  "pending",
  "succeeded",
  "failed",
]);

// --- Catalog ---

export const category = pgTable("category", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ...timestamps(),
});

export const product = pgTable(
  "product",
  {
    id: id(),
    categoryId: uuid("category_id").references(() => category.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description").default("").notNull(),
    status: productStatus("status").default("draft").notNull(),
    /** Option names in display order, e.g. ["Size", "Color"]. */
    optionNames: text("option_names")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    ...timestamps(),
  },
  (t) => [
    index("product_category_idx").on(t.categoryId),
    index("product_status_idx").on(t.status),
  ],
);

/** Holds price and stock. A product without options still has one variant. */
export const productVariant = pgTable(
  "product_variant",
  {
    id: id(),
    productId: uuid("product_id")
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    sku: text("sku").notNull().unique(),
    /** E.g. { Size: "M", Color: "Black" }; {} for a product without options. */
    options: jsonb("options")
      .$type<Record<string, string>>()
      .default({})
      .notNull(),
    /** Selling price, with any product discount already applied. */
    price: rupiah("price").notNull(),
    /** Strikethrough price; null when the product is not on sale. */
    compareAtPrice: rupiah("compare_at_price"),
    stock: integer("stock").default(0).notNull(),
    weightGrams: integer("weight_grams").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("product_variant_options_unique").on(t.productId, t.options),
    check("product_variant_price_check", sql`${t.price} > 0`),
    check(
      "product_variant_compare_at_price_check",
      sql`${t.compareAtPrice} > ${t.price}`,
    ),
    check("product_variant_stock_check", sql`${t.stock} >= 0`),
    check("product_variant_weight_check", sql`${t.weightGrams} > 0`),
  ],
);

export const productImage = pgTable(
  "product_image",
  {
    id: id(),
    productId: uuid("product_id")
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    /** Set when the image belongs to one specific variant. */
    variantId: uuid("variant_id").references(() => productVariant.id, {
      onDelete: "set null",
    }),
    /** Object key in the PRODUCT_IMAGES R2 bucket, not a URL. */
    r2Key: text("r2_key").notNull().unique(),
    alt: text("alt").default("").notNull(),
    position: integer("position").default(0).notNull(),
    createdAt: timestamptz("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("product_image_product_idx").on(t.productId, t.position),
    index("product_image_variant_idx").on(t.variantId),
  ],
);

// --- Shopping ---

/**
 * Guests are identified by the cart ID in a signed cookie.
 * On login, the guest cart is merged into the user's cart.
 */
export const cart = pgTable(
  "cart",
  {
    id: id(),
    /** Null for guests. */
    userId: text("user_id")
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps(),
  },
  // For cleaning up abandoned guest carts.
  (t) => [index("cart_updated_idx").on(t.updatedAt)],
);

export const cartItem = pgTable(
  "cart_item",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => cart.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariant.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    /** Price the shopper last saw for this item, to point out a change. */
    seenPrice: rupiah("seen_price").notNull(),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    index("cart_item_variant_idx").on(t.variantId),
    check("cart_item_quantity_check", sql`${t.quantity} > 0`),
  ],
);

export const address = pgTable(
  "address",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    ...addressColumns(),
    isDefault: boolean("is_default").default(false).notNull(),
    ...timestamps(),
  },
  (t) => [
    index("address_user_idx").on(t.userId),
    uniqueIndex("address_one_default_per_user")
      .on(t.userId)
      .where(sql`${t.isDefault}`),
  ],
);

/** Discount code. An order can use at most one voucher. */
export const voucher = pgTable(
  "voucher",
  {
    id: id(),
    /** Uppercase letters and digits only, e.g. SAVE10. */
    code: varchar("code", { length: 30 }).notNull().unique(),
    type: voucherType("type").notNull(),
    /** Percent (1-100) or rupiah, depending on type. */
    value: rupiah("value").notNull(),
    /** Discount cap for percentage vouchers. */
    maxDiscount: rupiah("max_discount"),
    minSubtotal: rupiah("min_subtotal").default(0).notNull(),
    startsAt: timestamptz("starts_at"),
    endsAt: timestamptz("ends_at"),
    /** Null means unlimited. */
    usageLimit: integer("usage_limit"),
    /** Limit per customer email; null means unlimited. */
    perCustomerLimit: integer("per_customer_limit"),
    usedCount: integer("used_count").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [
    check("voucher_code_check", sql`${t.code} ~ '^[A-Z0-9]+$'`),
    check(
      "voucher_value_check",
      sql`${t.value} > 0 and (${t.type} <> 'percentage' or ${t.value} <= 100)`,
    ),
    check("voucher_max_discount_check", sql`${t.maxDiscount} > 0`),
    check("voucher_min_subtotal_check", sql`${t.minSubtotal} >= 0`),
    check("voucher_period_check", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "voucher_usage_check",
      sql`${t.usedCount} >= 0 and ${t.usedCount} <= ${t.usageLimit}`,
    ),
    check("voucher_per_customer_check", sql`${t.perCustomerLimit} > 0`),
  ],
);

// --- Orders ---

/** The address is copied here so past orders never change. */
export const order = pgTable(
  "order",
  {
    id: id(),
    orderNumber: text("order_number").notNull().unique(),
    /** Null for guests. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    status: orderStatus("status").default("pending_payment").notNull(),
    /** Always lowercase, so per-customer voucher limits can be counted. */
    customerEmail: text("customer_email").notNull(),
    ...addressColumns(),
    subtotal: rupiah("subtotal").notNull(),
    voucherId: uuid("voucher_id").references(() => voucher.id, {
      onDelete: "set null",
    }),
    /** Copy of the voucher code at the time of ordering. */
    voucherCode: text("voucher_code"),
    discount: rupiah("discount").default(0).notNull(),
    shippingCost: rupiah("shipping_cost").notNull(),
    total: rupiah("total").notNull(),
    /** RajaOngkir courier code, e.g. "jne". */
    courier: text("courier").notNull(),
    /** Service of the courier, e.g. "REG". */
    courierService: text("courier_service").notNull(),
    /** Total weight that the shipping cost was calculated for. */
    weightGrams: integer("weight_grams").notNull(),
    trackingNumber: text("tracking_number"),
    note: text("note"),
    /** Until when the order keeps its stock without being paid. */
    expiresAt: timestamptz("expires_at").notNull(),
    paidAt: timestamptz("paid_at"),
    shippedAt: timestamptz("shipped_at"),
    ...timestamps(),
  },
  (t) => [
    index("order_user_idx").on(t.userId, t.createdAt),
    index("order_status_idx").on(t.status, t.createdAt),
    index("order_voucher_idx").on(t.voucherId, t.customerEmail),
    // For finding unpaid orders whose time is up.
    index("order_expiry_idx")
      .on(t.expiresAt)
      .where(sql`${t.status} = 'pending_payment'`),
    check("order_weight_check", sql`${t.weightGrams} > 0`),
    check("order_email_check", sql`${t.customerEmail} = lower(${t.customerEmail})`),
    check(
      "order_discount_check",
      sql`${t.discount} >= 0 and ${t.discount} <= ${t.subtotal}`,
    ),
    check(
      "order_total_check",
      sql`${t.shippingCost} >= 0 and ${t.total} = ${t.subtotal} - ${t.discount} + ${t.shippingCost}`,
    ),
  ],
);

/** Name, SKU, options, and price are copies taken at the time of ordering. */
export const orderItem = pgTable(
  "order_item",
  {
    id: id(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariant.id, {
      onDelete: "set null",
    }),
    productName: text("product_name").notNull(),
    sku: text("sku").notNull(),
    options: jsonb("options")
      .$type<Record<string, string>>()
      .default({})
      .notNull(),
    unitPrice: rupiah("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    index("order_item_order_idx").on(t.orderId),
    index("order_item_variant_idx").on(t.variantId),
    check("order_item_quantity_check", sql`${t.quantity} > 0`),
    check("order_item_price_check", sql`${t.unitPrice} >= 0`),
  ],
);

// --- Payments (DOKU Checkout) ---

/** One row per DOKU payment page; an order can have several. */
export const payment = pgTable(
  "payment",
  {
    id: id(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "restrict" }),
    /** DOKU order.invoice_number: at most 30 characters, no symbols. */
    invoiceNumber: varchar("invoice_number", { length: 30 }).notNull().unique(),
    /** Request-Id header. Reuse the same value when retrying the request. */
    requestId: varchar("request_id", { length: 128 }).notNull().unique(),
    status: paymentStatus("status").default("pending").notNull(),
    amount: rupiah("amount").notNull(),
    /** Total of succeeded and in-progress refunds. */
    refundedAmount: rupiah("refunded_amount").default(0).notNull(),
    /** response.payment.url */
    checkoutUrl: text("checkout_url"),
    /** channel.id from the notification, e.g. VIRTUAL_ACCOUNT_BCA. */
    channel: text("channel"),
    expiresAt: timestamptz("expires_at"),
    paidAt: timestamptz("paid_at"),
    ...timestamps(),
  },
  (t) => [
    index("payment_order_idx").on(t.orderId),
    // Prevents two active payment pages for the same order.
    uniqueIndex("payment_one_pending_per_order")
      .on(t.orderId)
      .where(sql`${t.status} = 'pending'`),
    check("payment_amount_check", sql`${t.amount} > 0`),
    check(
      "payment_refunded_amount_check",
      sql`${t.refundedAmount} >= 0 and ${t.refundedAmount} <= ${t.amount}`,
    ),
    check(
      "payment_invoice_number_check",
      sql`${t.invoiceNumber} ~ '^[A-Za-z0-9]+$'`,
    ),
  ],
);

/** Log of DOKU notifications, so duplicates are not processed twice. */
export const paymentNotification = pgTable(
  "payment_notification",
  {
    /** Request-Id header sent by DOKU. */
    requestId: varchar("request_id", { length: 128 }).primaryKey(),
    /** Null when the invoice is not recognized. */
    paymentId: uuid("payment_id").references(() => payment.id, {
      onDelete: "restrict",
    }),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamptz("received_at").defaultNow().notNull(),
    processedAt: timestamptz("processed_at"),
  },
  (t) => [index("payment_notification_payment_idx").on(t.paymentId)],
);

/** Full or partial refund; a payment can have several. */
export const refund = pgTable(
  "refund",
  {
    id: id(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "restrict" }),
    /** Request-Id header. Reuse the same value when retrying the request. */
    requestId: varchar("request_id", { length: 128 }).notNull().unique(),
    method: refundMethod("method").notNull(),
    status: refundStatus("status").default("pending").notNull(),
    amount: rupiah("amount").notNull(),
    reason: text("reason").notNull(),
    /** Destination account, required for bank_transfer. */
    bankName: text("bank_name"),
    bankAccountNumber: text("bank_account_number"),
    bankAccountName: text("bank_account_name"),
    /** DOKU approval code or bank transfer reference number. */
    reference: text("reference"),
    /** Admin who created the refund. */
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    completedAt: timestamptz("completed_at"),
    ...timestamps(),
  },
  (t) => [
    index("refund_payment_idx").on(t.paymentId),
    index("refund_status_idx").on(t.status),
    check("refund_amount_check", sql`${t.amount} > 0`),
    check(
      "refund_bank_account_check",
      sql`${t.method} <> 'bank_transfer' or (${t.bankName} is not null and ${t.bankAccountNumber} is not null and ${t.bankAccountName} is not null)`,
    ),
  ],
);

// --- Relations ---

export const categoryRelations = relations(category, ({ many }) => ({
  products: many(product),
}));

export const productRelations = relations(product, ({ one, many }) => ({
  category: one(category, {
    fields: [product.categoryId],
    references: [category.id],
  }),
  variants: many(productVariant),
  images: many(productImage),
}));

export const productVariantRelations = relations(
  productVariant,
  ({ one, many }) => ({
    product: one(product, {
      fields: [productVariant.productId],
      references: [product.id],
    }),
    images: many(productImage),
  }),
);

export const productImageRelations = relations(productImage, ({ one }) => ({
  product: one(product, {
    fields: [productImage.productId],
    references: [product.id],
  }),
  variant: one(productVariant, {
    fields: [productImage.variantId],
    references: [productVariant.id],
  }),
}));

export const cartRelations = relations(cart, ({ one, many }) => ({
  user: one(user, { fields: [cart.userId], references: [user.id] }),
  items: many(cartItem),
}));

export const cartItemRelations = relations(cartItem, ({ one }) => ({
  cart: one(cart, { fields: [cartItem.cartId], references: [cart.id] }),
  variant: one(productVariant, {
    fields: [cartItem.variantId],
    references: [productVariant.id],
  }),
}));

export const addressRelations = relations(address, ({ one }) => ({
  user: one(user, { fields: [address.userId], references: [user.id] }),
}));

export const voucherRelations = relations(voucher, ({ many }) => ({
  orders: many(order),
}));

export const orderRelations = relations(order, ({ one, many }) => ({
  user: one(user, { fields: [order.userId], references: [user.id] }),
  voucher: one(voucher, {
    fields: [order.voucherId],
    references: [voucher.id],
  }),
  items: many(orderItem),
  payments: many(payment),
}));

export const orderItemRelations = relations(orderItem, ({ one }) => ({
  order: one(order, { fields: [orderItem.orderId], references: [order.id] }),
  variant: one(productVariant, {
    fields: [orderItem.variantId],
    references: [productVariant.id],
  }),
}));

export const paymentRelations = relations(payment, ({ one, many }) => ({
  order: one(order, { fields: [payment.orderId], references: [order.id] }),
  notifications: many(paymentNotification),
  refunds: many(refund),
}));

export const refundRelations = relations(refund, ({ one }) => ({
  payment: one(payment, {
    fields: [refund.paymentId],
    references: [payment.id],
  }),
  admin: one(user, { fields: [refund.createdBy], references: [user.id] }),
}));

export const paymentNotificationRelations = relations(
  paymentNotification,
  ({ one }) => ({
    payment: one(payment, {
      fields: [paymentNotification.paymentId],
      references: [payment.id],
    }),
  }),
);
