import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

/**
 * One day's bug-report counts split by severity.
 *
 * The ordering here matches the visual stacking on the chart (critical at the
 * top of the stack so it draws attention even on low-volume days). Days with
 * zero reports are still represented so the timeline keeps a consistent step
 * across the selected window.
 */
export interface BugReportsDailyPoint {
  day: string;
  critical: number;
  high: number;
  medium: number;
  low: number;
  unknown: number;
  total: number;
}

interface BugReportsDailyChartProps {
  data: BugReportsDailyPoint[];
}

const STACK_KEYS: Array<{ key: keyof BugReportsDailyPoint; label: string; color: string }> = [
  // Most-impactful at the top of the legend / tooltip; rendered last so it sits
  // visually on top of the stack.
  { key: "critical", label: "critical", color: "#f87171" },
  { key: "high", label: "high", color: "#fb923c" },
  { key: "medium", label: "medium", color: "#facc15" },
  { key: "low", label: "low", color: "#34d399" },
  { key: "unknown", label: "unknown", color: "#71717a" },
];

/**
 * Daily `boost bug-report` volume stacked by `bug.severity`.
 *
 * Counts come from `SKILLS_QUERIES.bugReportsByDaySeverity`; a separate
 * pivot step on the Skills page collapses (day, severity) pairs into one row
 * per day so recharts can stack the series.
 */
export function BugReportsDailyChart({ data }: BugReportsDailyChartProps) {
  if (data.length === 0) {
    return <div className="empty">No `boost bug-report` spans in this window.</div>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
          <defs>
            {STACK_KEYS.map(({ key, color }) => (
              <linearGradient key={String(key)} id={`bugSev-${String(key)}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.85} />
                <stop offset="100%" stopColor={color} stopOpacity={0.25} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
          <XAxis
            dataKey="day"
            stroke="#94a3b8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={formatTick}
            minTickGap={20}
          />
          <YAxis
            stroke="#94a3b8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={36}
          />
          <Tooltip
            cursor={{ stroke: "rgba(220,38,38,0.18)", strokeWidth: 1 }}
            contentStyle={{
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: 8,
              fontSize: 12,
              fontFamily: "var(--font)",
              padding: "8px 12px",
              boxShadow: "0 6px 24px rgba(15,23,42,0.08)",
              color: "#0f172a",
            }}
            labelStyle={{ color: "#64748b", marginBottom: 4 }}
            itemStyle={{ color: "#0f172a", padding: 0 }}
            labelFormatter={(v) => formatTooltipLabel(String(v))}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, color: "#64748b", paddingTop: 6 }}
            iconType="circle"
            iconSize={8}
          />
          {STACK_KEYS.slice().reverse().map(({ key, label, color }) => (
            <Area
              key={String(key)}
              type="monotone"
              dataKey={String(key)}
              name={label}
              stackId="bugs"
              stroke={color}
              fill={`url(#bugSev-${String(key)})`}
              strokeWidth={1.25}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function formatTick(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatTooltipLabel(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
