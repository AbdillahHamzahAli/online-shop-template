import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "~/db/client.server";
import { product, productImage, productVariant } from "~/db/schema";
import {
  deleteImage,
  detectImageFormat,
  getProductImages,
  isImageKey,
  isRequestTooLarge,
  moveImage,
  updateImage,
  uploadImages,
} from "~/lib/catalog/images.server";
import { createTestDb } from "~/test/db.server";

const MB = 1024 * 1024;

const signatures = {
  jpg: "\xff\xd8\xff\xe0\0\x10JFIF\0",
  png: "\x89PNG\r\n\x1a\n\0\0\0\rIHDR",
  webp: "RIFF\x24\0\0\0WEBPVP8 ",
  avif: "\0\0\0\x1cftypavif\0\0\0\0avifmif1miaf",
  avifAsCompatibleBrand: "\0\0\0\x1cftypmif1\0\0\0\0mif1avifmiaf",
};
const bytes = (text: string) =>
  Uint8Array.from(text, (character) => character.charCodeAt(0));
const image = (name: string, format: keyof typeof signatures = "jpg") =>
  new File([bytes(signatures[format])], name);

/** The parts of R2 that uploads use, kept in memory. */
function createBucket() {
  const objects = new Map<string, { type?: string; content: Uint8Array }>();
  const bucket = {
    async put(key: string, value: Blob, options: R2PutOptions) {
      const metadata = options.httpMetadata as R2HTTPMetadata;
      objects.set(key, {
        type: metadata.contentType,
        content: new Uint8Array(await value.arrayBuffer()),
      });
    },
    async delete(key: string) {
      objects.delete(key);
    },
  };
  return { bucket: bucket as unknown as R2Bucket, fake: bucket, objects };
}

let db: Db;
let productId: string;
let otherProductId: string;

beforeAll(async () => {
  db = await createTestDb();
});

// The tests share a database, so each one gets its own products.
beforeEach(async () => {
  const products = await db
    .insert(product)
    .values([
      { name: "Shirt", slug: crypto.randomUUID() },
      { name: "Hat", slug: crypto.randomUUID() },
    ])
    .returning();
  [productId, otherProductId] = products.map((row) => row.id);
});

async function addVariant(owner: string, sku: string) {
  const [variant] = await db
    .insert(productVariant)
    .values({ productId: owner, sku, price: 1000, weightGrams: 100 })
    .returning();
  return variant.id;
}

/** Add rows without objects. The alt text identifies them in `order()`. */
async function addImages(owner: string, ...alts: string[]) {
  const rows = await db
    .insert(productImage)
    .values(
      alts.map((alt, position) => ({
        productId: owner,
        r2Key: `products/${owner}/${crypto.randomUUID()}.jpg`,
        alt,
        position,
      })),
    )
    .returning();
  return rows.map((row) => row.id);
}

const order = async (owner = productId) =>
  (await getProductImages(db, owner)).images.map((row) => row.alt);

const positions = async () =>
  (
    await db
      .select({ position: productImage.position })
      .from(productImage)
      .where(eq(productImage.productId, productId))
      .orderBy(productImage.position)
  ).map((row) => row.position);

describe("detectImageFormat", () => {
  it.each([
    ["jpg", signatures.jpg],
    ["png", signatures.png],
    ["webp", signatures.webp],
    ["avif", signatures.avif],
    ["avif", signatures.avifAsCompatibleBrand],
  ])("recognizes %s", (format, content) => {
    expect(detectImageFormat(bytes(content))).toBe(format);
  });

  it.each([
    ["nothing", ""],
    ["HTML", "<!doctype html><script>alert(1)</script>"],
    ["SVG", '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ["GIF", "GIF89a\x01\0\x01\0"],
    ["HEIC", "\0\0\0\x18ftypheic\0\0\0\0mif1heic"],
    ["the version of a HEIC that spells avif", "\0\0\0\x14ftypheicavifheic"],
    ["avif after the brand list", "\0\0\0\x14ftypheic\0\0\0\0heicavif"],
    ["another RIFF file", "RIFF\x24\0\0\0WAVEfmt "],
    ["a truncated JPEG", signatures.jpg.slice(0, 2)],
    ["a truncated PNG", signatures.png.slice(0, 7)],
    ["a truncated WebP", signatures.webp.slice(0, 11)],
    ["a truncated AVIF", signatures.avif.slice(0, 11)],
    ["a signature that is not at the start", ` ${signatures.png}`],
  ])("refuses %s", (_name, content) => {
    expect(detectImageFormat(bytes(content))).toBeNull();
  });
});

describe("isImageKey", () => {
  const id = "0b5cfd5e-6d9f-4a57-9f3c-1f2f0f5a7b11";

  it("accepts the keys that uploads create", () => {
    expect(isImageKey(`products/${id}/${id}.webp`)).toBe(true);
  });

  it.each([
    "",
    "products/",
    `products/${id}`,
    `products/${id}/`,
    `products/${id}/${id}`,
    `products/${id}/${id}.svg`,
    `products/${id}/${id}.jpg.html`,
    `products/${id}/${id}.jpg\n`,
    `products/${id}/../${id}/${id}.jpg`,
    `../products/${id}/${id}.jpg`,
    `/products/${id}/${id}.jpg`,
    `backups/${id}/${id}.jpg`,
    `products/${id.toUpperCase()}/${id}.jpg`,
  ])("refuses %j", (key) => {
    expect(isImageKey(key)).toBe(false);
  });
});

describe("isRequestTooLarge", () => {
  const tooLarge = (length?: string) =>
    isRequestTooLarge(
      new Headers(length === undefined ? {} : { "Content-Length": length }),
    );

  it("allows ten images of the largest size", () => {
    expect(tooLarge(String(50 * MB + 10_000))).toBe(false);
  });

  it.each([String(51 * MB), "many", undefined])("refuses %j", (length) => {
    expect(tooLarge(length)).toBe(true);
  });
});

describe("uploadImages", () => {
  it("stores the files after the existing images, in order", async () => {
    await addImages(productId, "first", "second");
    const { bucket, objects } = createBucket();
    const files = [
      image("a", "png"),
      image("b", "webp"),
      image("c", "avif"),
      image("d", "jpg"),
    ];

    expect(await uploadImages(db, bucket, { productId, files })).toEqual({
      ok: true,
    });

    const { images } = await getProductImages(db, productId);
    expect(images.slice(0, 2).map((row) => row.alt)).toEqual([
      "first",
      "second",
    ]);
    const stored = images.slice(2).map((row) => row.r2Key);
    expect(stored.map((key) => objects.get(key)?.type)).toEqual([
      "image/png",
      "image/webp",
      "image/avif",
      "image/jpeg",
    ]);
    expect(objects.size).toBe(4);
    for (const key of stored) {
      expect(key.startsWith(`products/${productId}/`)).toBe(true);
      expect(isImageKey(key)).toBe(true);
    }
    expect(objects.get(stored[0])?.content).toEqual(bytes(signatures.png));
    expect(await positions()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("decides the type from the content, not the declared type", async () => {
    const { bucket, objects } = createBucket();
    const file = new File([bytes(signatures.png)], "photo.jpg", {
      type: "image/jpeg",
    });
    await uploadImages(db, bucket, { productId, files: [file] });
    const [[key, object]] = [...objects];
    expect(key).toMatch(/\.png$/);
    expect(object.type).toBe("image/png");
  });

  it("reports the files it refuses and keeps the good ones", async () => {
    const { bucket, objects } = createBucket();
    const largest = new Uint8Array(5 * MB);
    largest.set(bytes(signatures.jpg));
    const files = [
      image("good.jpg"),
      new File(["<!doctype html>"], "page.jpg", { type: "image/jpeg" }),
      new File(["<svg></svg>"], "logo.svg", { type: "image/svg+xml" }),
      new File([], "empty.png", { type: "image/png" }),
      new File([largest], "largest.jpg"),
      new File([largest, "x"], "too-large.jpg"),
    ];

    const wrongType = "Not a JPEG, PNG, WebP, or AVIF image.";
    expect(await uploadImages(db, bucket, { productId, files })).toEqual({
      ok: false,
      fieldErrors: {
        images: [
          `page.jpg: ${wrongType}`,
          `logo.svg: ${wrongType}`,
          "empty.png: The file is empty.",
          "too-large.jpg: The file is larger than 5 MB.",
        ],
      },
    });
    expect(objects.size).toBe(2);
    expect(await order()).toHaveLength(2);
  });

  it("gives concurrent uploads different positions", async () => {
    const { bucket } = createBucket();
    const upload = () =>
      uploadImages(db, bucket, { productId, files: [image("a"), image("b")] });
    await Promise.all([upload(), upload(), upload()]);
    expect(await positions()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  describe("when a step fails", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      return () => vi.restoreAllMocks();
    });

    const notSaved = (name: string) => ({
      ok: false,
      fieldErrors: { images: [`${name}: Could not be saved. Try again.`] },
    });

    it("saves no row when R2 refuses the object, and goes on", async () => {
      const { bucket, fake, objects } = createBucket();
      vi.spyOn(fake, "put").mockRejectedValueOnce(new Error("R2 is down"));
      const files = [image("a.jpg"), image("b.jpg")];
      expect(await uploadImages(db, bucket, { productId, files })).toEqual(
        notSaved("a.jpg"),
      );
      const { images } = await getProductImages(db, productId);
      expect(images.map((row) => row.r2Key)).toEqual([...objects.keys()]);
      expect(images).toHaveLength(1);
    });

    it("leaves no object when R2 stores it but reports an error", async () => {
      const { bucket, fake, objects } = createBucket();
      const { put } = fake;
      vi.spyOn(fake, "put").mockImplementation(async (...args) => {
        await put(...args);
        throw new Error("Timed out");
      });
      const files = [image("a.jpg")];
      expect(await uploadImages(db, bucket, { productId, files })).toEqual(
        notSaved("a.jpg"),
      );
      expect(objects.size).toBe(0);
      expect(await order()).toEqual([]);
    });

    it("leaves no object when the row cannot be saved", async () => {
      const { bucket, objects } = createBucket();
      const files = [image("a.jpg")];
      // The foreign key refuses a product that does not exist.
      const missing = crypto.randomUUID();
      expect(
        await uploadImages(db, bucket, { productId: missing, files }),
      ).toEqual(notSaved("a.jpg"));
      expect(objects.size).toBe(0);
    });

    it("keeps the object when the row was saved before the error", async () => {
      const { bucket, objects } = createBucket();
      const { transaction } = db;
      vi.spyOn(db, "transaction").mockImplementation(async (...args) => {
        await transaction.apply(db, args);
        throw new Error("Connection lost");
      });
      const files = [image("a.jpg")];
      expect(await uploadImages(db, bucket, { productId, files })).toEqual({
        ok: true,
      });
      const { images } = await getProductImages(db, productId);
      expect(images.map((row) => row.r2Key)).toEqual([...objects.keys()]);
      expect(images).toHaveLength(1);
    });

    it("still reports the failure when the clean-up also fails", async () => {
      const { bucket, fake } = createBucket();
      vi.spyOn(fake, "put").mockRejectedValue(new Error("R2 is down"));
      vi.spyOn(fake, "delete").mockRejectedValue(new Error("R2 is down"));
      const files = [image("a.jpg")];
      expect(await uploadImages(db, bucket, { productId, files })).toEqual(
        notSaved("a.jpg"),
      );
    });

    it("deletes the row even when R2 cannot delete the object", async () => {
      const { bucket, fake } = createBucket();
      vi.spyOn(fake, "delete").mockRejectedValue(new Error("R2 is down"));
      const [imageId] = await addImages(productId, "a");
      expect(
        await deleteImage(db, bucket, { productId, imageId }),
      ).toMatchObject({ ok: true });
      expect(await order()).toEqual([]);
    });
  });
});

describe("updateImage", () => {
  const load = async (imageId: string) =>
    (await getProductImages(db, productId)).images.find(
      (row) => row.id === imageId,
    );

  it("saves the alt text and links and unlinks a variant", async () => {
    const [imageId] = await addImages(productId, "old");
    const variantId = await addVariant(productId, "SHIRT");
    const input = { productId, imageId, alt: "new" };

    expect(await updateImage(db, { ...input, variantId })).toMatchObject({
      ok: true,
    });
    expect(await load(imageId)).toMatchObject({ alt: "new", variantId });

    await updateImage(db, { ...input, variantId: null });
    expect(await load(imageId)).toMatchObject({ alt: "new", variantId: null });
  });

  it("refuses a variant of another product and changes nothing", async () => {
    const [imageId] = await addImages(productId, "old");
    const variantId = await addVariant(otherProductId, "HAT");
    expect(
      await updateImage(db, { productId, imageId, alt: "new", variantId }),
    ).toEqual({
      ok: false,
      fieldErrors: { variantId: ["This variant no longer exists."] },
    });
    expect(await load(imageId)).toMatchObject({ alt: "old", variantId: null });
  });
});

describe("moveImage", () => {
  it.each([
    [0, ["c", "a", "b", "d"]],
    [1, ["a", "c", "b", "d"]],
    [3, ["a", "b", "d", "c"]],
    [99, ["a", "b", "d", "c"]],
  ])("moves an image to position %i", async (position, expected) => {
    const ids = await addImages(productId, "a", "b", "c", "d");
    await moveImage(db, { productId, imageId: ids[2], position });
    expect(await order()).toEqual(expected);
    expect(await positions()).toEqual([0, 1, 2, 3]);
  });

  it("changes nothing when the same request is repeated", async () => {
    const ids = await addImages(productId, "a", "b", "c", "d");
    const input = { productId, imageId: ids[3], position: 1 };
    await moveImage(db, input);
    await moveImage(db, input);
    expect(await order()).toEqual(["a", "d", "b", "c"]);
  });

  it("closes the gaps that deleted images leave", async () => {
    const ids = await addImages(productId, "a", "b", "c", "d");
    const { bucket } = createBucket();
    await deleteImage(db, bucket, { productId, imageId: ids[1] });
    await moveImage(db, { productId, imageId: ids[3], position: 0 });
    expect(await order()).toEqual(["d", "a", "c"]);
    expect(await positions()).toEqual([0, 1, 2]);
  });

  it("keeps positions unique when moves and uploads overlap", async () => {
    const ids = await addImages(productId, "a", "b", "c", "d");
    const { bucket } = createBucket();
    await Promise.all([
      moveImage(db, { productId, imageId: ids[0], position: 3 }),
      uploadImages(db, bucket, { productId, files: [image("e")] }),
      moveImage(db, { productId, imageId: ids[3], position: 0 }),
      moveImage(db, { productId, imageId: ids[1], position: 2 }),
    ]);
    expect(await positions()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("deleteImage", () => {
  it("removes the row and the object, and only once", async () => {
    const { bucket, objects } = createBucket();
    const files = [image("a"), image("b")];
    await uploadImages(db, bucket, { productId, files });
    const [first, second] = (await getProductImages(db, productId)).images;

    const input = { productId, imageId: first.id };
    expect(await deleteImage(db, bucket, input)).toMatchObject({ ok: true });
    expect([...objects.keys()]).toEqual([second.r2Key]);
    expect(await deleteImage(db, bucket, input)).toMatchObject({ ok: false });
    expect(await order()).toHaveLength(1);
  });
});

it("never touches an image through another product", async () => {
  const [imageId] = await addImages(productId, "a", "b");
  const { bucket } = createBucket();
  const wrong = { productId: otherProductId, imageId };
  const notFound = { ok: false, formError: "This image no longer exists." };

  expect(
    await updateImage(db, { ...wrong, alt: "stolen", variantId: null }),
  ).toEqual(notFound);
  expect(await moveImage(db, { ...wrong, position: 1 })).toEqual(notFound);
  expect(await deleteImage(db, bucket, wrong)).toEqual(notFound);
  expect(await order()).toEqual(["a", "b"]);
  expect(await order(otherProductId)).toEqual([]);
});
