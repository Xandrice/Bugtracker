"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState } from "@/components/ui/Section";

type Unit = "count" | "currency";

// Every chart here has one series, so they all use the first slot.
const SERIES = "var(--chart-1)";
const AXIS_TICK = { fontSize: 12, fill: "var(--muted-foreground)" } as const;
const GRID = "var(--border)";
const CURSOR = { fill: "var(--foreground)", fillOpacity: 0.05 } as const;

const tooltipStyle = {
  backgroundColor: "var(--elevated)",
  border: "1px solid var(--border)",
  borderRadius: 7,
  boxShadow: "var(--aui-shadow-popover)",
  fontSize: 12,
  color: "var(--foreground)",
};
const tooltipItemStyle = { color: "var(--foreground)" };

const FORMATS: Record<Unit, { short: Intl.NumberFormat; full: Intl.NumberFormat }> = {
  count: {
    short: new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }),
    full: new Intl.NumberFormat("en-US"),
  },
  currency: {
    short: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }),
    full: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }),
  },
};
// Compact only from 10,000 up: "1.1K" would label both 1,080 and 1,140.
const short = (unit: Unit) => (value: unknown) => {
  const number = Number(value) || 0;
  return FORMATS[unit][Math.abs(number) < 10_000 ? "full" : "short"].format(number);
};
const full = (unit: Unit) => (value: unknown) => FORMATS[unit].full.format(Number(value) || 0);

function NoData({ height, label }: { height: number; label: string }) {
  return (
    <div className="flex items-center justify-center" style={{ height }}>
      <EmptyState title={label} />
    </div>
  );
}

export function HorizontalBarPanel({
  data,
  valueLabel,
  unit = "count",
  height = 280,
  emptyLabel = "No data available",
}: {
  data: { name: string; count: number }[];
  valueLabel: string;
  unit?: Unit;
  height?: number;
  emptyLabel?: string;
}) {
  if (!data.length) return <NoData height={height} label={emptyLabel} />;
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 52, top: 0, bottom: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" tick={AXIS_TICK} width={112} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} cursor={CURSOR} formatter={full(unit)} />
          <Bar dataKey="count" name={valueLabel} fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={16}>
            <LabelList dataKey="count" position="right" formatter={short(unit)} fill="var(--foreground)" fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VerticalBarPanel({
  data,
  xKey,
  valueLabel,
  unit = "count",
  height = 280,
  emptyLabel = "No data available",
}: {
  data: Record<string, string | number>[];
  xKey: string;
  valueLabel: string;
  unit?: Unit;
  height?: number;
  emptyLabel?: string;
}) {
  if (!data.length) return <NoData height={height} label={emptyLabel} />;
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 0, right: 0, top: 20, bottom: 0 }}>
          <XAxis dataKey={xKey} tick={AXIS_TICK} axisLine={{ stroke: GRID }} tickLine={false} />
          <YAxis hide />
          <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} cursor={CURSOR} formatter={full(unit)} />
          <Bar dataKey="count" name={valueLabel} fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={32}>
            <LabelList dataKey="count" position="top" formatter={short(unit)} fill="var(--foreground)" fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One measure over time. Measures on different scales get a chart each. */
export function TrendPanel({
  data,
  xKey,
  dataKey,
  valueLabel,
  unit = "count",
  height = 200,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  dataKey: string;
  valueLabel: string;
  unit?: Unit;
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey={xKey} tick={AXIS_TICK} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={32} />
          <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={52} domain={["auto", "auto"]} tickFormatter={short(unit)} />
          <Tooltip contentStyle={tooltipStyle} itemStyle={tooltipItemStyle} cursor={{ stroke: "var(--border-strong)" }} formatter={full(unit)} />
          <Line
            type="linear"
            dataKey={dataKey}
            name={valueLabel}
            stroke={SERIES}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
