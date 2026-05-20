import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ActivityPoint {
  day: string;
  commands: number;
  conversations: number;
}

interface ActivityChartProps {
  data: ActivityPoint[];
}

// Two series on one chart so you can eyeball per-day usage:
//   • Commands  — bar (volume); the headline of "how busy was Boost".
//   • Convos    — area on a secondary axis (very different magnitude
//                 than commands, otherwise the line gets flattened).
export function ActivityChart({ data }: ActivityChartProps) {
  if (data.length === 0) {
    return <div className="empty">No activity in this window.</div>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
        >
          <defs>
            <linearGradient id="cmdBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity={0.9} />
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.5} />
            </linearGradient>
            <linearGradient id="convArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16a34a" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#16a34a" stopOpacity={0.02} />
            </linearGradient>
          </defs>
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
            yAxisId="cmd"
            stroke="#94a3b8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={36}
          />
          <YAxis
            yAxisId="conv"
            orientation="right"
            stroke="#94a3b8"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={28}
          />
          <Tooltip
            cursor={{ fill: "rgba(99,102,241,0.06)" }}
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
          <Bar
            yAxisId="cmd"
            dataKey="commands"
            name="Commands"
            fill="url(#cmdBar)"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
          <Area
            yAxisId="conv"
            dataKey="conversations"
            name="Conversations"
            type="monotone"
            stroke="#16a34a"
            strokeWidth={2}
            fill="url(#convArea)"
            dot={false}
          />
        </ComposedChart>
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
