import { Link } from "react-router";
import type { StoreProductCard } from "~/lib/catalog/storefront.server";
import { Price } from "./price";
import { ProductPhoto } from "./product-photo";

export function ProductGrid({ products }: { products: StoreProductCard[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:gap-x-6 lg:grid-cols-3">
      {products.map((product) => (
        <li key={product.id}>
          <Link
            to={`/produk/${product.slug}`}
            prefetch="intent"
            className="group flex flex-col gap-3"
          >
            <ProductPhoto image={product.image} />
            <div className="flex flex-col gap-1">
              <h3 className="line-clamp-2 underline-offset-4 wrap-anywhere group-hover:underline">
                {product.name}
              </h3>
              <Price
                price={product.price}
                compareAtPrice={product.compareAtPrice}
                isLowest={product.hasOtherPrices}
              />
              {product.isSoldOut && (
                <p className="text-sm text-muted-foreground">Stok habis</p>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
