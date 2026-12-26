import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { getCatalogCounts } from "~/lib/catalog/queries.server";
import { dbContext } from "~/lib/context.server";
import type { Route } from "./+types/dashboard";

export function loader({ context }: Route.LoaderArgs) {
  return getCatalogCounts(context.get(dbContext));
}

export function meta() {
  return [{ title: "Dashboard | Admin" }];
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const counts = [
    { label: "Products", value: loaderData.products },
    { label: "Active products", value: loaderData.activeProducts },
    { label: "Variants out of stock", value: loaderData.outOfStockVariants },
  ];
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {counts.map(({ label, value }) => (
          <Card key={label}>
            <CardHeader>
              <CardDescription>{label}</CardDescription>
              <CardTitle className="text-3xl tabular-nums">{value}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
    </>
  );
}
