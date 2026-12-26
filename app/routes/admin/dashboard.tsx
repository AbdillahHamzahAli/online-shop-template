import { Link } from "react-router";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { getCatalogCounts } from "~/lib/catalog/queries.server";
import { dbContext } from "~/lib/context.server";
import { getOrderCounts } from "~/lib/orders/admin-orders.server";
import type { Route } from "./+types/dashboard";

export async function loader({ context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const [orders, catalog] = await Promise.all([
    getOrderCounts(db),
    getCatalogCounts(db),
  ]);
  return { orders, catalog };
}

export function meta() {
  return [{ title: "Dashboard | Admin" }];
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { orders, catalog } = loaderData;
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Count
          label="Orders to ship"
          value={orders.toShip}
          to="/admin/orders?status=to_ship"
        />
        <Count
          label="Refunds to do"
          value={orders.toRefund}
          to="/admin/orders?status=needs_refund"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Count label="Products" value={catalog.products} />
        <Count label="Active products" value={catalog.activeProducts} />
        <Count
          label="Variants out of stock"
          value={catalog.outOfStockVariants}
        />
      </div>
    </>
  );
}

type CountProps = {
  label: string;
  value: number;
  /** The page that lists what was counted. */
  to?: string;
};

function Count({ label, value, to }: CountProps) {
  const card = (
    <Card className={to && "transition-colors group-hover:bg-muted"}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{value}</CardTitle>
      </CardHeader>
    </Card>
  );
  return to ? (
    <Link
      to={to}
      className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {card}
    </Link>
  ) : (
    card
  );
}
