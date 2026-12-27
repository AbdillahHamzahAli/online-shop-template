import { RouterContextProvider } from "react-router";
import { expect, it } from "vitest";
import { imagesContext } from "~/lib/server/context.server";
import { loader } from "~/routes/images.$";

const id = "0b5cfd5e-6d9f-4a57-9f3c-1f2f0f5a7b11";
const key = `products/${id}/${id}.png`;
const etag = '"abc123"';

/** Holds one image, and one object that must stay private. */
const objects: Record<string, string> = { [key]: "pixels", "backup.sql": "x" };
const bucket = {
  async head(name: string) {
    if (!(name in objects)) return null;
    return {
      size: objects[name].length,
      httpEtag: etag,
      httpMetadata: { contentType: "image/png" },
    };
  },
  async get(name: string) {
    const object = await bucket.head(name);
    return object && { ...object, body: new Response(objects[name]).body };
  },
};

function request(path: string, init?: RequestInit) {
  const context = new RouterContextProvider();
  context.set(imagesContext, bucket as unknown as R2Bucket);
  return loader({
    request: new Request("http://shop.test/images/x", init),
    params: { "*": path },
    context,
  } as unknown as Parameters<typeof loader>[0]);
}

it("serves an image with safe, long-lived headers", async () => {
  const response = await request(key);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("pixels");
  expect(Object.fromEntries(response.headers)).toEqual({
    "cache-control": "public, max-age=31536000, immutable",
    "content-length": "6",
    "content-type": "image/png",
    etag,
    "x-content-type-options": "nosniff",
  });
});

it("answers HEAD with the same headers and no body", async () => {
  const get = await request(key);
  const head = await request(key, { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(head.body).toBeNull();
  expect([...head.headers]).toEqual([...get.headers]);
});

it.each([etag, `W/${etag}`, `"other", ${etag}`, "*"])(
  "answers 304 when the browser has the image: %s",
  async (value) => {
    for (const method of ["GET", "HEAD"]) {
      const headers = { "If-None-Match": value };
      const response = await request(key, { method, headers });
      expect(response.status).toBe(304);
      expect(response.body).toBeNull();
      expect(response.headers.get("ETag")).toBe(etag);
    }
  },
);

it("sends the image when the browser has another version", async () => {
  const headers = { "If-None-Match": '"other"' };
  expect((await request(key, { headers })).status).toBe(200);
});

it.each(["", "products/", "backup.sql", key.replace(id, crypto.randomUUID())])(
  "answers 404 for %j",
  async (path) => {
    const response = await request(path);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
  },
);
