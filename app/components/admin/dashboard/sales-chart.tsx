import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "~/components/ui/chart";
import { formatRupiah } from "~/lib/format";
import type { SalesReport } from "~/lib/reports/sales-report.server";

const config = {
  sales: { label: "Sales", color: "var(--chart-5)" },
  refunds: { label: "Refunds", color: "var(--chart-2)" },
} satisfies ChartConfig;

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 2,
});

/** Sales and refunds side by side, for every month, day, or hour. */
export function SalesChart({ series }: { series: SalesReport["series"] }) {
  if (series.every(({ sales, refunds }) => sales === 0 && refunds === 0)) {
    return (
      <p className="text-muted-foreground">
        No sales or refunds in this period.
      </p>
    );
  }
  return (
    <ChartContainer config={config} className="aspect-auto h-72 w-full">
      <BarChart
        accessibilityLayer
        title="Sales and refunds"
        data={series}
        barGap={2}
        margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={12}
        />
        <YAxis
          width="auto"
          tickLine={false}
          axisLine={false}
          tickFormatter={(amount: number) => compact.format(amount)}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, [item]) => item?.payload.name}
              formatter={(amount, key) => (
                <>
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: `var(--color-${key})` }}
                    className="size-2.5 shrink-0 self-center rounded-[2px]"
                  />
                  <span className="text-muted-foreground">
                    {config[key as keyof typeof config].label}
                  </span>
                  <span className="ml-auto pl-4 font-medium tabular-nums">
                    {formatRupiah(Number(amount))}
                  </span>
                </>
              )}
            />
          }
        />
        {/* Without a sorter, the legend has the same order as the bars. */}
        <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
        <Bar
          dataKey="sales"
          fill="var(--color-sales)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
        />
        <Bar
          dataKey="refunds"
          fill="var(--color-refunds)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
        />
      </BarChart>
    </ChartContainer>
  );
}
