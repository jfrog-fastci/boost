import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface SkillVolumePoint {
  day: string;
  bundledSkill: number;
  boostQuery: number;
}

interface SkillsVolumeChartProps {
  data: SkillVolumePoint[];
}

/** Daily volume: bundled `boost skill` vs `boost query` invocations.stacked-ish bars grouped by day via two Bars (grouped bars). */
export function SkillsVolumeChart({ data }: SkillsVolumeChartProps) {
  if (data.length === 0) {
    return <div className="empty">No bundled skill / query activity in this window.</div>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
          <defs>
            <linearGradient id="skillBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.55} />
            </linearGradient>
            <linearGradient id="queryBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.55} />
            </linearGradient>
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
            cursor={{ fill: "rgba(139,92,246,0.06)" }}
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
            dataKey="bundledSkill"
            name="boost skill"
            fill="url(#skillBar)"
            radius={[4, 4, 0, 0]}
            maxBarSize={22}
          />
          <Bar
            dataKey="boostQuery"
            name="boost query"
            fill="url(#queryBar)"
            radius={[4, 4, 0, 0]}
            maxBarSize={22}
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
