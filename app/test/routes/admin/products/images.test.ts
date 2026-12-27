import { RouterContextProvider } from "react-router";
import { expect, it } from "vitest";
import { dbContext, imagesContext } from "~/lib/server/context.server";
import { action } from "~/routes/admin/products/images";

/** These requests must be refused before the database or R2 is used. */
function submit(request: Request) {
  const context = new RouterContextProvider();
  context.set(dbContext, {} as never);
  context.set(imagesContext, {} as never);
  return action({
    request,
    params: { productId: crypto.randomUUID() },
    context,
  } as unknown as Parameters<typeof action>[0]);
}

async function post(formData: FormData) {
  const { headers, body } = new Response(formData);
  const content = await new Response(body).arrayBuffer();
  return new Request("http://shop.test/", {
    method: "POST",
    body: content,
    headers: {
      "Content-Type": headers.get("Content-Type")!,
      "Content-Length": String(content.byteLength),
    },
  });
}

it("refuses a request that is too large without reading it", async () => {
  const request = new Request("http://shop.test/", {
    method: "POST",
    body: "small, but the header is what counts",
    headers: { "Content-Length": String(200 * 1024 * 1024) },
  });
  expect(await submit(request)).toMatchObject({
    data: { ok: false, formError: expect.any(String) },
    init: { status: 413 },
  });
  expect(request.bodyUsed).toBe(false);
});

it("refuses no images and more than ten images", async () => {
  const formData = new FormData();
  formData.set("intent", "upload");
  expect(await submit(await post(formData))).toEqual({
    ok: false,
    fieldErrors: { images: ["Choose at least one image."] },
  });

  for (let i = 0; i < 11; i++) formData.append("images[]", new File(["x"], "x"));
  expect(await submit(await post(formData))).toEqual({
    ok: false,
    fieldErrors: { images: ["Upload at most 10 images at a time."] },
  });
});

it("refuses an unknown intent", async () => {
  const formData = new FormData();
  formData.set("intent", "none");
  expect(await submit(await post(formData))).toMatchObject({ ok: false });
});
