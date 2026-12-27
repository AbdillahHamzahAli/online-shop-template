import { ImageIcon } from "lucide-react";
import { data } from "react-router";
import { z } from "zod";
import { ImageList } from "~/components/admin/images/image-list";
import {
  MAX_ALT_LENGTH,
  MAX_IMAGES_PER_REQUEST,
} from "~/components/admin/images/limits";
import { UploadImages } from "~/components/admin/images/upload-images";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import {
  deleteImage,
  getProductImages,
  isRequestTooLarge,
  moveImage,
  updateImage,
  uploadImages,
} from "~/lib/catalog/images.server";
import { useProduct } from "~/lib/catalog/use-product";
import { type ActionResult, parseForm } from "~/lib/form";
import { dbContext, imagesContext } from "~/lib/server/context.server";
import { requireUuid } from "~/lib/server/params.server";
import { logRefusal } from "~/lib/server/log.server";
import type { Route } from "./+types/images";

export async function loader({ params, context }: Route.LoaderArgs) {
  const productId = requireUuid(params.productId);
  return getProductImages(context.get(dbContext), productId);
}

const imageForm = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("upload"),
    images: z
      .array(z.instanceof(File), "Choose at least one image.")
      .max(
        MAX_IMAGES_PER_REQUEST,
        `Upload at most ${MAX_IMAGES_PER_REQUEST} images at a time.`,
      ),
  }),
  z.object({
    intent: z.literal("update"),
    imageId: z.guid(),
    alt: z
      .string()
      .trim()
      .max(MAX_ALT_LENGTH, `Use at most ${MAX_ALT_LENGTH} characters.`),
    variantId: z
      .union([z.literal(""), z.guid()], "Choose a variant.")
      .default("")
      .transform((value) => value || null),
  }),
  z.object({
    intent: z.literal("move"),
    imageId: z.guid(),
    position: z.coerce.number().int().min(0),
  }),
  z.object({ intent: z.literal("delete"), imageId: z.guid() }),
]);

export async function action({ request, params, context }: Route.ActionArgs) {
  const productId = requireUuid(params.productId);
  if (isRequestTooLarge(request.headers)) {
    const result: ActionResult = {
      ok: false,
      formError: "The upload is too large. Choose fewer or smaller images.",
    };
    return data(result, { status: 413 });
  }
  const form = parseForm(imageForm, await request.formData());
  if (!form.ok) return form;

  const db = context.get(dbContext);
  const bucket = context.get(imagesContext);
  switch (form.data.intent) {
    case "upload":
      return logRefusal(
        uploadImages(db, bucket, { productId, files: form.data.images }),
      );
    case "update":
      return logRefusal(updateImage(db, { productId, ...form.data }));
    case "move":
      return logRefusal(moveImage(db, { productId, ...form.data }));
    case "delete":
      return logRefusal(deleteImage(db, bucket, { productId, ...form.data }));
  }
}

export default function ProductImages({ loaderData }: Route.ComponentProps) {
  const { images, variants } = loaderData;
  const { optionNames } = useProduct();
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Images</h2>
      <UploadImages />
      {images.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ImageIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No images yet</EmptyTitle>
            <EmptyDescription>
              The first image is the main image of the product.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ImageList
          images={images}
          variants={variants}
          optionNames={optionNames}
        />
      )}
    </section>
  );
}
