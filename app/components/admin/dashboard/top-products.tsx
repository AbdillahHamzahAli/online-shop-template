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
import { formatNumber, formatRupiah } from "~/lib/format";
import type { SalesReport } from "~/lib/reports/sales-report.server";

type TopProduct = SalesReport["topProducts"][number];

export function TopProducts({ products }: { products: TopProduct[] }) {
  if (products.length === 0) {
    return (
      <p className="text-muted-foreground">Nothing sold in this period.</p>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Product</TableHead>
          <TableHead className="text-right">Sold</TableHead>
          <TableHead className="text-right">Revenue</TableHead>
          <TableHead className="text-right">In stock</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((product) => (
          <TableRow key={product.productId ?? product.name}>
            <TableCell className="w-full min-w-44 whitespace-normal">
              <div className="flex items-center gap-3">
                <Photo imageKey={product.imageKey} />
                <div className="min-w-0">
                  <p className="line-clamp-2 font-medium wrap-anywhere">
                    {product.productId ? (
                      <Link
                        to={`/admin/products/${product.productId}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {product.name}
                      </Link>
                    ) : (
                      product.name
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    {product.category ?? "Uncategorised"}
                  </p>
                </div>
              </div>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatNumber(product.units)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatRupiah(product.revenue)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {product.stock === null ? "Deleted" : formatNumber(product.stock)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Photo({ imageKey }: { imageKey: string | undefined }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-white">
      {imageKey ? (
        <img
          src={`/images/${imageKey}`}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}
