import { ImageIcon } from "lucide-react";
import { Link } from "react-router";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import type { ProductListItem } from "~/lib/catalog/products.server";
import { formatRupiah } from "~/lib/format";
import { ProductStatusBadge } from "./product-status";

/** On small screens, price and stock move below the name. */
export function ProductTable({ products }: { products: ProductListItem[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-0 pl-4">
            <span className="sr-only">Image</span>
          </TableHead>
          <TableHead>Product</TableHead>
          <TableHead className="max-md:pr-4">Status</TableHead>
          <TableHead className="text-right max-md:hidden">Price</TableHead>
          <TableHead className="pr-4 text-right max-md:hidden">Stock</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((product) => (
          <ProductRow key={product.id} product={product} />
        ))}
      </TableBody>
    </Table>
  );
}

function ProductRow({ product }: { product: ProductListItem }) {
  const { id, name, status, categoryName, imageKey, offer } = product;
  return (
    <TableRow>
      <TableCell className="pl-4">
        <ProductThumbnail imageKey={imageKey} />
      </TableCell>
      <TableCell className="whitespace-normal wrap-anywhere">
        <Link
          to={`/admin/products/${id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {name}
        </Link>
        <div className="text-muted-foreground">
          {categoryName ?? "Uncategorised"}
        </div>
        <div className="tabular-nums md:hidden">
          {offer ? (
            <>
              <div>{formatPriceRange(offer)}</div>
              <div>{offer.stock} in stock</div>
            </>
          ) : (
            <NoActiveVariants />
          )}
        </div>
      </TableCell>
      <TableCell className="max-md:pr-4">
        <ProductStatusBadge status={status} />
      </TableCell>
      {offer ? (
        <>
          <TableCell className="text-right tabular-nums max-md:hidden">
            {formatPriceRange(offer)}
          </TableCell>
          <TableCell className="pr-4 text-right tabular-nums max-md:hidden">
            {offer.stock}
          </TableCell>
        </>
      ) : (
        <TableCell colSpan={2} className="pr-4 text-right max-md:hidden">
          <NoActiveVariants />
        </TableCell>
      )}
    </TableRow>
  );
}

function NoActiveVariants() {
  return <span className="text-muted-foreground">No active variants</span>;
}

function ProductThumbnail({ imageKey }: { imageKey: string | undefined }) {
  // Images may shrink to nothing in a table column without `max-w-none`.
  const className = "size-10 max-w-none rounded-md bg-muted";
  return imageKey ? (
    <img
      src={`/images/${imageKey}`}
      alt=""
      loading="lazy"
      className={`${className} object-cover`}
    />
  ) : (
    <div className={`${className} grid place-items-center`}>
      <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
    </div>
  );
}

function formatPriceRange({
  minPrice,
  maxPrice,
}: NonNullable<ProductListItem["offer"]>) {
  return minPrice === maxPrice
    ? formatRupiah(minPrice)
    : `${formatRupiah(minPrice)} - ${formatRupiah(maxPrice)}`;
}
