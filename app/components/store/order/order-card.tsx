import { useId } from "react";

type OrderCardProps = {
  title: string;
  /** A remark in a strip along the bottom of the card. */
  remark?: string;
  children: React.ReactNode;
};

/** One bordered block on the order page. */
export function OrderCard({ title, remark, children }: OrderCardProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col border border-foreground bg-background"
    >
      <div className="flex flex-col items-start gap-4 p-5">
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        {children}
      </div>
      {remark && (
        <p className="border-t border-foreground bg-muted px-5 py-3 text-sm">
          {remark}
        </p>
      )}
    </section>
  );
}
