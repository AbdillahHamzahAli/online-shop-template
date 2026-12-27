import { isImageKey } from "~/lib/catalog/images.server";
import { imagesContext } from "~/lib/server/context.server";
import type { Route } from "./+types/images.$";

/** Serves product images from R2 to everyone. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const key = params["*"];
  if (!isImageKey(key)) return notFound();

  const bucket = context.get(imagesContext);
  const object: (R2Object & Partial<R2ObjectBody>) | null =
    request.method === "HEAD" ? await bucket.head(key) : await bucket.get(key);
  if (!object) return notFound();

  const headers = new Headers({
    ETag: object.httpEtag,
    // A key is never reused for another image.
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
  if (matchesEtag(request.headers.get("If-None-Match"), object.httpEtag)) {
    await object.body?.cancel();
    return new Response(null, { status: 304, headers });
  }
  headers.set(
    "Content-Type",
    object.httpMetadata?.contentType ?? "application/octet-stream",
  );
  headers.set("Content-Length", String(object.size));
  return new Response(object.body, { headers });
}

function notFound() {
  return new Response("Not found", { status: 404 });
}

function matchesEtag(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch
    .split(",")
    .map((tag) => tag.trim().replace(/^W\//, ""))
    .some((tag) => tag === etag || tag === "*");
}
