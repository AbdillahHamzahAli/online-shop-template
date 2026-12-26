import { useState } from "react";
import { Link } from "react-router";
import { storeSearch } from "~/lib/store-search";
import { cn } from "~/lib/utils";

export type CategoryIndexEntry = {
  label: string;
  /** Null for the entry that leads to all products. */
  slug: string | null;
  imageKey: string | undefined;
};

/**
 * The opening of the home page: category names as large type. The name being
 * pointed at grows wider and shows its photo. Small screens only list them.
 */
export function CategoryIndex({ entries }: { entries: CategoryIndexEntry[] }) {
  const [active, setActive] = useState(0);
  const hasPhotos = entries.some(({ imageKey }) => imageKey);
  return (
    <section className="dark bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 pt-8 pb-14 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:px-8 md:pt-12 md:pb-20">
        <div className="flex flex-col gap-4">
          <h1 className="text-lg">Mau cari apa?</h1>
          <ul>
            {entries.map(({ label, slug }, index) => (
              <li key={slug}>
                <Link
                  to={{
                    pathname: "/produk",
                    search: storeSearch({ categorySlug: slug ?? undefined }),
                  }}
                  prefetch="intent"
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  className="grid text-[clamp(2.5rem,6.5vw,5.25rem)] leading-[1.12] font-semibold tracking-tight wrap-anywhere *:[grid-area:1/1]"
                >
                  <span
                    className={cn(
                      "transition-[font-stretch,color] duration-200 motion-reduce:transition-none",
                      index === active
                        ? "md:font-stretch-expanded"
                        : "md:text-muted-foreground",
                    )}
                  >
                    {label}
                  </span>
                  {/* Reserves the height of the wide name, so that the list
                      does not jump when a long name needs another line. */}
                  <span
                    aria-hidden="true"
                    className="invisible md:font-stretch-expanded"
                  >
                    {label}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {hasPhotos && (
          <div
            aria-hidden="true"
            className="relative aspect-square bg-white max-md:hidden"
          >
            {entries.map(
              ({ slug, imageKey }, index) =>
                imageKey && (
                  <img
                    key={slug}
                    src={`/images/${imageKey}`}
                    alt=""
                    loading="lazy"
                    className={cn(
                      "absolute inset-0 size-full object-contain",
                      index !== active && "invisible",
                    )}
                  />
                ),
            )}
          </div>
        )}
      </div>
    </section>
  );
}
