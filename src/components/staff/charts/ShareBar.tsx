import { EmptyState } from "@/components/ui/Section";

const SLOTS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)"];

/** Parts of a whole, for up to three parts: one bar, with every value written out below it. */
export function ShareBar({
  data,
  format,
  emptyLabel = "No data available",
}: {
  data: { name: string; value: number }[];
  format: (value: number) => string;
  emptyLabel?: string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (!total) return <EmptyState title={emptyLabel} />;
  const share = (value: number) => {
    const percent = (value / total) * 100;
    return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
  };
  return (
    <div className="space-y-4">
      <div aria-hidden="true" className="flex h-5 gap-0.5 overflow-hidden rounded-sm">
        {data.map((item, index) =>
          item.value > 0 ? (
            <div
              key={item.name}
              title={`${item.name}: ${format(item.value)} (${share(item.value)})`}
              style={{ flexGrow: item.value, flexBasis: 0, minWidth: 3, background: SLOTS[index % SLOTS.length] }}
            />
          ) : null
        )}
      </div>
      <dl className="space-y-2 text-[13px]">
        {data.map((item, index) => (
          <div key={item.name} className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: SLOTS[index % SLOTS.length] }} />
            <dt className="text-muted-foreground">{item.name}</dt>
            <dd className="ml-auto tabular-nums text-foreground">{format(item.value)}</dd>
            <dd className="w-10 text-right tabular-nums text-muted-foreground">{share(item.value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
