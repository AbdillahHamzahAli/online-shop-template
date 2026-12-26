import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { formatRupiah } from "~/lib/format";

type ShareTableProps = {
  /** What the rows are, e.g. "Category". */
  label: string;
  rows: { name: string; amount: number }[];
};

/** Amounts with their part of the total. */
export function ShareTable({ label, rows }: ShareTableProps) {
  const total = rows.reduce((sum, { amount }) => sum + amount, 0);
  if (total === 0) {
    return <p className="text-muted-foreground">Nothing sold in this period.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{label}</TableHead>
          <TableHead className="text-right">Sales</TableHead>
          <TableHead className="text-right">Share</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="tabular-nums">
        {rows.map(({ name, amount }) => (
          <TableRow key={name}>
            <TableCell className="whitespace-normal wrap-anywhere">
              {name}
            </TableCell>
            <TableCell className="text-right">{formatRupiah(amount)}</TableCell>
            <TableCell className="text-right">
              {formatShare(amount / total)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function formatShare(share: number): string {
  const percent = Math.round(share * 100);
  return percent === 0 ? "<1%" : `${percent}%`;
}
