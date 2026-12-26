import { createRequestHandler, RouterContextProvider } from "react-router";
import { createDb } from "~/db/client.server";
import { createAuth } from "~/lib/auth.server";
import { authContext, dbContext, imagesContext } from "~/lib/context.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    // The database connection is only opened when the first query runs.
    const db = createDb(env.HYPERDRIVE.connectionString);
    const context = new RouterContextProvider();
    context.set(dbContext, db);
    context.set(imagesContext, env.PRODUCT_IMAGES);
    context.set(
      authContext,
      createAuth({
        db,
        secret: env.BETTER_AUTH_SECRET,
        baseURL: env.BETTER_AUTH_URL,
      }),
    );
    return requestHandler(request, context);
  },
} satisfies ExportedHandler<Env>;
