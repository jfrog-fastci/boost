export interface BarListItem {
  label: string;
  value: number;
}

interface BarListProps {
  items: BarListItem[];
  valueLabel?: string;
  emptyMessage?: string;
}

// Horizontal bar list inspired by Vercel/Tinybird dashboards. Each row
// is a label + a translucent bar scaled to the largest value, with the
// raw count right-aligned. Better than a Recharts BarChart for short
// categorical lists (top commands, OS mix, version mix, etc.).
export function BarList({
  items,
  valueLabel = "count",
  emptyMessage = "No data in this window.",
}: BarListProps) {
  if (items.length === 0) {
    return <div className="empty">{emptyMessage}</div>;
  }

  const max = Math.max(...items.map((i) => i.value), 1);

  return (
    <ul className="bar-list" aria-label={valueLabel}>
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / max) * 100));
        return (
          <li key={item.label} className="bar-row">
            <div className="bar-row-track" aria-hidden>
              <div className="bar-row-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="bar-row-content">
              <span className="bar-row-label" title={item.label}>
                {item.label}
              </span>
              <span className="bar-row-value">{item.value.toLocaleString()}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
