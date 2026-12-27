import { createRequestHandler, RouterContextProvider } from "react-router";
import { createDb } from "~/db/client.server";
import { createAuth } from "~/lib/auth/auth.server";
import { createConfig } from "~/lib/server/config.server";
import {
  authContext,
  browserErrorLimitContext,
  configContext,
  dbContext,
  imagesContext,
} from "~/lib/server/context.server";
import { runScheduledJobs } from "~/lib/server/scheduled-jobs.server";
import { withTrace } from "~/lib/server/trace.server";
import { traceRequest } from "~/lib/server/trace-request.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env) {
    return traceRequest(request, async () => {
      // The database connection is only opened when the first query runs.
      const db = createDb(env.HYPERDRIVE.connectionString);
      const context = new RouterContextProvider();
      context.set(dbContext, db);
      context.set(imagesContext, env.PRODUCT_IMAGES);
      context.set(browserErrorLimitContext, env.BROWSER_ERROR_LIMIT);
      context.set(configContext, createConfig(env));
      context.set(
        authContext,
        createAuth({
          db,
          secret: env.BETTER_AUTH_SECRET,
          baseURL: env.BETTER_AUTH_URL,
        }),
      );
      return requestHandler(request, context);
    });
  },

  async scheduled(_controller, env) {
    await withTrace({ type: "system" }, () =>
      runScheduledJobs(
        createDb(env.HYPERDRIVE.connectionString),
        createConfig(env),
      ),
    );
  },
} satisfies ExportedHandler<Env>;
