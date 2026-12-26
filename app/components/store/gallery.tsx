import { useState } from "react";
import type { StoreProduct } from "~/lib/catalog/storefront.server";
import { ProductPhoto } from "./product-photo";

type GalleryProps = {
  images: StoreProduct["images"];
  variantId: string;
  productName: string;
};

/**
 * Shows the photo of the chosen variant until another photo is picked. Give it
 * the variant as its key, so that a new variant starts with its own photo.
 */
export function Gallery({ images, variantId, productName }: GalleryProps) {
  const [pickedId, setPickedId] = useState<string>();
  const shown =
    images.find(({ id }) => id === pickedId) ??
    images.find((image) => image.variantId === variantId) ??
    images[0];
  return (
    <div className="flex flex-col gap-3">
      <ProductPhoto
        image={shown && { ...shown, alt: shown.alt || productName }}
        isMain
      />
      {images.length > 1 && (
        <ul className="grid grid-cols-5 gap-3">
          {images.map((image, index) => (
            <li key={image.id}>
              <button
                type="button"
                aria-label={`Tampilkan foto ${index + 1}`}
                aria-pressed={image === shown}
                onClick={() => setPickedId(image.id)}
                className="block w-full border border-transparent outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring aria-pressed:border-foreground"
              >
                <ProductPhoto image={{ ...image, alt: "" }} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
