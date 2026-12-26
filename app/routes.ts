import {
  type RouteConfig,
  index,
  layout,
  prefix,
  route,
} from "@react-router/dev/routes";

export default [
  layout("routes/store/layout.tsx", [
    index("routes/store/home.tsx"),
    route("produk", "routes/store/products.tsx"),
    route("produk/:slug", "routes/store/product.tsx"),
    route("keranjang", "routes/store/cart.tsx"),
    route("checkout", "routes/store/checkout.tsx"),
    route("pesanan/:orderId", "routes/store/order.tsx"),
    route("*", "routes/store/not-found.ts"),
  ]),
  route("checkout/tujuan", "routes/store/checkout-destinations.ts"),
  route("checkout/ongkir", "routes/store/checkout-rates.ts"),
  route("pesanan/:orderId/bayar", "routes/store/order-payment.ts"),
  route("pesanan/:orderId/cek-bayar", "routes/store/order-payment-check.ts"),
  route("pesanan/:orderId/lacak", "routes/store/order-tracking.ts"),
  route("api/doku/notifications", "routes/api.doku.notifications.ts"),
  route("api/auth/*", "routes/api.auth.$.ts"),
  route("api/health", "routes/api.health.ts"),
  route("images/*", "routes/images.$.ts"),

  // Outside the admin layout, so the guard does not apply to it.
  route("admin/login", "routes/admin/login.tsx"),
  route("admin", "routes/admin/layout.tsx", [
    index("routes/admin/dashboard.tsx"),
    route("categories", "routes/admin/categories.tsx"),
    route("vouchers", "routes/admin/vouchers/index.tsx"),
    ...prefix("orders", [
      index("routes/admin/orders/index.tsx"),
      route(":orderId", "routes/admin/orders/order.tsx"),
    ]),
    ...prefix("products", [
      index("routes/admin/products/index.tsx"),
      route("new", "routes/admin/products/new.tsx"),
      route(":productId", "routes/admin/products/product.tsx", [
        index("routes/admin/products/details.tsx"),
        route("variants", "routes/admin/products/variants.tsx"),
        route("images", "routes/admin/products/images.tsx"),
      ]),
    ]),
  ]),
] satisfies RouteConfig;
