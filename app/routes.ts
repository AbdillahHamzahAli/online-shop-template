import {
  type RouteConfig,
  index,
  prefix,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("api/auth/*", "routes/api.auth.$.ts"),
  route("api/health", "routes/api.health.ts"),
  route("images/*", "routes/images.$.ts"),

  // Outside the admin layout, so the guard does not apply to it.
  route("admin/login", "routes/admin/login.tsx"),
  route("admin", "routes/admin/layout.tsx", [
    index("routes/admin/dashboard.tsx"),
    route("categories", "routes/admin/categories.tsx"),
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
