import { Link, useNavigate, useNavigation } from "react-router";
import { SalesChart } from "~/components/admin/dashboard/sales-chart";
import { ShareTable } from "~/components/admin/dashboard/share-table";
import { TopProducts } from "~/components/admin/dashboard/top-products";
import { channelName } from "~/components/admin/orders/channel-name";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { countOutOfStockVariants } from "~/lib/catalog/queries.server";
import { formatNumber, formatRupiah } from "~/lib/format";
import { getOrderCounts } from "~/lib/orders/admin-orders.server";
import { PERIODS, periodLabels } from "~/lib/reports/period";
import { getSalesReport, reportFilters } from "~/lib/reports/sales-report.server";
import { dbContext } from "~/lib/server/context.server";
import type { Route } from "./+types/dashboard";

export async function loader({ url, context }: Route.LoaderArgs) {
  const db = context.get(dbContext);
  const { period } = reportFilters.parse(Object.fromEntries(url.searchParams));
  const [report, orders, outOfStock] = await Promise.all([
    getSalesReport(db, period),
    getOrderCounts(db),
    countOutOfStockVariants(db),
  ]);
  return { period, report, orders, outOfStock };
}

export function meta() {
  return [{ title: "Dashboard | Admin" }];
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { period, report, orders, outOfStock } = loaderData;
  const { totals, series, topProducts, categories, channels } = report;
  const navigate = useNavigate();
  const isLoading = useNavigation().state === "loading";
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <Figure
          label="Orders to ship"
          value={formatNumber(orders.toShip)}
          to="/admin/orders?status=to_ship"
        />
        <Figure
          label="Refunds to do"
          value={formatNumber(orders.toRefund)}
          to="/admin/orders?status=needs_refund"
        />
        <Figure
          label="Variants out of stock"
          value={formatNumber(outOfStock)}
        />
      </div>
      <Tabs
        value={period}
        onValueChange={(value) =>
          void navigate(
            { search: `period=${value}` },
            { preventScrollReset: true },
          )
        }
        className="gap-4"
      >
        <TabsList aria-label="Period">
          {PERIODS.map((option) => (
            <TabsTrigger key={option} value={option} className="px-3">
              {periodLabels[option]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent
          value={period}
          aria-busy={isLoading}
          className="flex flex-col gap-4 transition-opacity aria-busy:opacity-60"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Total sales" value={formatRupiah(totals.sales)} />
            <Figure label="Refunds" value={formatRupiah(totals.refunds)} />
            <Figure label="Orders" value={formatNumber(totals.orders)} />
            <Figure label="Products sold" value={formatNumber(totals.units)} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <Section
                title="Sales overview"
                description="Payments received and refunds sent, including shipping"
              >
                <SalesChart series={series} />
              </Section>
              <Section title="Top selling products">
                <TopProducts products={topProducts} />
              </Section>
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <Section
                title="Sales by category"
                description="Before discounts and shipping"
              >
                <ShareTable
                  label="Category"
                  rows={categories.map(({ name, amount }) => ({
                    name: name ?? "Uncategorised",
                    amount,
                  }))}
                />
              </Section>
              <Section title="Sales by payment method">
                <ShareTable
                  label="Method"
                  rows={channels.map(({ channel, amount }) => ({
                    name: channel ? channelName(channel) : "Unknown",
                    amount,
                  }))}
                />
              </Section>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}

type SectionProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
};

function Section({ title, description, children }: SectionProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

type FigureProps = {
  label: string;
  value: string;
  /** The page that lists what was counted. */
  to?: string;
};

function Figure({ label, value, to }: FigureProps) {
  const card = (
    <Card className={to && "transition-colors group-hover:bg-muted"}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl wrap-anywhere">{value}</CardTitle>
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
