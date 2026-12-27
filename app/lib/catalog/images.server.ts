import { and, asc, eq, max } from "drizzle-orm";
import {
  findSizeProblem,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_REQUEST,
} from "~/components/admin/images/limits";
import type { Db } from "~/db/client.server";
import { productImage, productVariant } from "~/db/schema";
import type { ActionResult } from "~/lib/form";
import { logError, logEvent } from "~/lib/server/log.server";
import { onCommit, transact } from "~/lib/server/transaction.server";
import { lockProduct } from "./lock-product.server";

/** The accepted formats: file extension in the R2 key and content type. */
const contentTypes = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};
type ImageExtension = keyof typeof contentTypes;

const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const imageKey = new RegExp(
  `^products/${uuid}/${uuid}\\.(?:${Object.keys(contentTypes).join("|")})$`,
);

/** Whether a key has the exact shape that uploads create. */
export function isImageKey(key: string): boolean {
  return imageKey.test(key);
}

/** Enough for the signatures below, including the brand list of an AVIF. */
const HEADER_BYTES = 64;

/** Decide the format from the first bytes. Names and declared types can lie. */
export function detectImageFormat(bytes: Uint8Array): ImageExtension | null {
  const header = String.fromCharCode(...bytes.subarray(0, HEADER_BYTES));
  if (header.startsWith("\xff\xd8\xff")) return "jpg";
  if (header.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (header.startsWith("RIFF") && header.startsWith("WEBP", 8)) return "webp";
  if (header.startsWith("ftyp", 4)) {
    // Box size, "ftyp", major brand, version, then the compatible brands.
    const boxSize = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
    const brands = header.slice(8, boxSize).match(/[^]{4}/g) ?? [];
    if (brands.some((brand, i) => i !== 1 && brand === "avif")) return "avif";
  }
  return null;
}

/** Room for the multipart boundaries and headers around the files. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const MAX_REQUEST_BYTES =
  MAX_IMAGES_PER_REQUEST * MAX_IMAGE_BYTES + MULTIPART_OVERHEAD_BYTES;

/**
 * Whether a request is too large to read into memory, which is 128 MB on
 * Workers. A request that does not say how large it is counts as too large.
 */
export function isRequestTooLarge(headers: Headers): boolean {
  const length = Number(headers.get("Content-Length") ?? NaN);
  return !(length <= MAX_REQUEST_BYTES);
}

/** What the images page shows: images in order, and variants to link. */
export async function getProductImages(db: Db, productId: string) {
  const [images, variants] = await Promise.all([
    db
      .select({
        id: productImage.id,
        r2Key: productImage.r2Key,
        alt: productImage.alt,
        variantId: productImage.variantId,
      })
      .from(productImage)
      .where(eq(productImage.productId, productId))
      .orderBy(...inOrder),
    db
      .select({
        id: productVariant.id,
        sku: productVariant.sku,
        options: productVariant.options,
      })
      .from(productVariant)
      .where(eq(productVariant.productId, productId))
      .orderBy(asc(productVariant.createdAt), asc(productVariant.id)),
  ]);
  return { images, variants };
}

/**
 * Store the files after the existing images, in the given order. A file that
 * fails does not stop the others: the result then has `ok: false` and one
 * `images` error per failed file, and the other files are stored.
 */
export async function uploadImages(
  db: Db,
  bucket: R2Bucket,
  { productId, files }: { productId: string; files: File[] },
): Promise<ActionResult> {
  const failures: string[] = [];
  // One at a time, so that positions follow the order of the files.
  for (const file of files) {
    const problem = await storeImage(db, bucket, productId, file);
    if (problem) failures.push(`${file.name}: ${problem}`);
  }
  return failures.length === 0
    ? { ok: true }
    : { ok: false, fieldErrors: { images: failures } };
}

/** Returns why the file was not stored, or undefined when it was. */
async function storeImage(
  db: Db,
  bucket: R2Bucket,
  productId: string,
  file: File,
): Promise<string | undefined> {
  const sizeProblem = findSizeProblem(file);
  if (sizeProblem) return sizeProblem;

  const header = await file.slice(0, HEADER_BYTES).arrayBuffer();
  const extension = detectImageFormat(new Uint8Array(header));
  if (!extension) return "Not a JPEG, PNG, WebP, or AVIF image.";

  const r2Key = `products/${productId}/${crypto.randomUUID()}.${extension}`;
  try {
    await bucket.put(r2Key, file, {
      httpMetadata: { contentType: contentTypes[extension] },
    });
    await appendImage(db, productId, r2Key);
    logEvent("An image was uploaded", { productId, r2Key });
  } catch (error) {
    logError("Could not store an image", { r2Key }, error);
    // The connection can break after the commit; then the row does exist.
    if (await hasImageRow(db, r2Key)) return;
    await deleteObject(bucket, r2Key);
    return "Could not be saved. Try again.";
  }
}

async function appendImage(db: Db, productId: string, r2Key: string) {
  await db.transaction(async (tx) => {
    await lockProduct(tx, productId);
    const [last] = await tx
      .select({ position: max(productImage.position) })
      .from(productImage)
      .where(eq(productImage.productId, productId));
    await tx
      .insert(productImage)
      .values({ productId, r2Key, position: (last.position ?? -1) + 1 });
  });
}

async function hasImageRow(db: Db, r2Key: string): Promise<boolean> {
  try {
    return (await db.$count(productImage, eq(productImage.r2Key, r2Key))) > 0;
  } catch {
    return false;
  }
}

/** Set the alternative text and the linked variant; null links to none. */
export function updateImage(
  db: Db,
  input: {
    productId: string;
    imageId: string;
    alt: string;
    variantId: string | null;
  },
): Promise<ActionResult> {
  const { productId, imageId, alt, variantId } = input;
  return transact(db, async (tx) => {
    // Keeps the variant from being deleted between the check and the update.
    await lockProduct(tx, productId);
    if (variantId) {
      const variants = await tx.$count(
        productVariant,
        and(
          eq(productVariant.id, variantId),
          eq(productVariant.productId, productId),
        ),
      );
      if (variants === 0) {
        return {
          ok: false,
          fieldErrors: { variantId: ["This variant no longer exists."] },
        };
      }
    }
    const updated = await tx
      .update(productImage)
      .set({ alt, variantId })
      .where(isImageOf(productId, imageId))
      .returning({ id: productImage.id });
    if (updated.length === 0) return imageNotFound;
    onCommit(tx, () =>
      logEvent("An image was changed", { productId, imageId, alt, variantId }),
    );
    return { ok: true, message: "Image saved" };
  });
}

/**
 * Move an image to a position, counted from 0, and renumber the others. The
 * target is absolute, so repeating the same request changes nothing.
 */
export function moveImage(
  db: Db,
  input: { productId: string; imageId: string; position: number },
): Promise<ActionResult> {
  const { productId, imageId, position } = input;
  return transact(db, async (tx) => {
    await lockProduct(tx, productId);
    const images = await tx
      .select({ id: productImage.id, position: productImage.position })
      .from(productImage)
      .where(eq(productImage.productId, productId))
      .orderBy(...inOrder);
    const moved = images.find((image) => image.id === imageId);
    if (!moved) return imageNotFound;

    const reordered = images.filter((image) => image !== moved);
    reordered.splice(position, 0, moved);
    for (const [index, image] of reordered.entries()) {
      if (image.position === index) continue;
      await tx
        .update(productImage)
        .set({ position: index })
        .where(isImageOf(productId, image.id));
    }
    const place = reordered.indexOf(moved) + 1;
    onCommit(tx, () =>
      logEvent("An image was moved", { productId, imageId, position: place }),
    );
    return {
      ok: true,
      message: `Image moved to position ${place} of ${images.length}`,
    };
  });
}

export async function deleteImage(
  db: Db,
  bucket: R2Bucket,
  { productId, imageId }: { productId: string; imageId: string },
): Promise<ActionResult> {
  const [deleted] = await db
    .delete(productImage)
    .where(isImageOf(productId, imageId))
    .returning({ r2Key: productImage.r2Key });
  if (!deleted) return imageNotFound;
  logEvent("An image was deleted", { productId, imageId, ...deleted });
  await deleteObject(bucket, deleted.r2Key);
  return { ok: true, message: "Image deleted" };
}

const imageNotFound: ActionResult = {
  ok: false,
  formError: "This image no longer exists.",
};

/** `position` can repeat in rows that did not come from this module. */
const inOrder = [
  asc(productImage.position),
  asc(productImage.createdAt),
  asc(productImage.id),
];

function isImageOf(productId: string, imageId: string) {
  return and(
    eq(productImage.id, imageId),
    eq(productImage.productId, productId),
  );
}

/** Nothing refers to the object any more, so a failure is only logged. */
async function deleteObject(bucket: R2Bucket, r2Key: string) {
  try {
    await bucket.delete(r2Key);
  } catch (error) {
    logError("Could not delete an image from R2", { r2Key }, error);
  }
}
