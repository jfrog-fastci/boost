import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface CompanyTrendPoint {
  day: string;
  // dynamic per-domain keys, e.g. { "jfrog.com": 14, "audiocodes.com": 0 }
  [domain: string]: number | string;
}

interface CompanyTrendChartProps {
  data: CompanyTrendPoint[];
  domains: string[];
  metric: "users" | "commands";
}

// Palette tuned for white background — six high-contrast hues plus
// a slate grey for the "Other" bucket. We rotate through them in
// the order companies are passed in (most-active first).
const PALETTE = [
  "#4f46e5", // indigo
  "#16a34a", // green
  "#db2777", // pink
  "#0891b2", // cyan
  "#f59e0b", // amber
  "#9333ea", // violet
  "#64748b", // slate (Other)
];

const METRIC_LABEL: Record<CompanyTrendChartProps["metric"], string> = {
  users: "active users",
  commands: "commands",
};

export function CompanyTrendChart({
  data,
  domains,
  metric,
}: CompanyTrendChartProps) {
  if (data.length === 0 || domains.length === 0) {
    return (
      <div className="empty">
        No per-company activity in this window yet — companies appear
        here once their masked session.user_email lands on a wrapped
        command span.
      </div>
    );
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#e5e7eb"
            vertical={false}
          />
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
            cursor={{ stroke: "rgba(99,102,241,0.18)", strokeWidth: 1 }}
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
            formatter={(value, name) => [
              `${value} ${METRIC_LABEL[metric]}`,
              String(name),
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: 12, color: "#64748b", paddingTop: 6 }}
            iconType="circle"
            iconSize={8}
          />
          {domains.map((domain, idx) => (
            <Line
              key={domain}
              type="monotone"
              dataKey={domain}
              stroke={PALETTE[idx % PALETTE.length]}
              strokeWidth={2}
              dot={{ r: 2.5, strokeWidth: 0 }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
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
