import { ImageIcon } from "lucide-react";
import { cn } from "~/lib/utils";

type ProductPhotoProps = {
  image: { r2Key: string; alt: string } | undefined;
  /** The photo a shopper came for, so it should not wait for the others. */
  isMain?: boolean;
  className?: string;
};

/**
 * A square photo on a light tile. Multiplying makes the white background of
 * product photos take the color of the tile.
 */
export function ProductPhoto({ image, isMain, className }: ProductPhotoProps) {
  return (
    <div
      className={cn(
        "flex aspect-square items-center justify-center bg-muted",
        className,
      )}
    >
      {image ? (
        <img
          src={`/images/${image.r2Key}`}
          alt={image.alt}
          loading={isMain ? "eager" : "lazy"}
          fetchPriority={isMain ? "high" : "auto"}
          className="size-full object-contain mix-blend-multiply"
        />
      ) : (
        <ImageIcon
          className="size-8 text-muted-foreground"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
