interface StatCardProps {
  label: string;
  value: number | null;
  hint?: string;
  isLoading?: boolean;
  error?: Error | null;
  // When provided, the card becomes a button that toggles a drill-down.
  // `expanded` controls the chevron orientation and aria-expanded state.
  onClick?: () => void;
  expanded?: boolean;
}

// Compact hero number used in the stat-row above the charts. Keeps the
// page legible at a glance: three big numbers, one short hint each.
//
// When `onClick` is supplied the card renders as a button with a chevron
// affordance so the user knows it drills into more detail.
export function StatCard({
  label,
  value,
  hint,
  isLoading,
  error,
  onClick,
  expanded,
}: StatCardProps) {
  const interactive = Boolean(onClick);
  const className = `stat-card ${interactive ? "stat-card-interactive" : ""} ${
    expanded ? "stat-card-expanded" : ""
  }`.trim();

  const content = (
    <>
      <div className="stat-label-row">
        <div className="stat-label">{label}</div>
        {interactive && (
          <span className={`stat-chevron ${expanded ? "open" : ""}`} aria-hidden>
            ▾
          </span>
        )}
      </div>
      <div className="stat-value-row">
        {error ? (
          <div className="stat-error">—</div>
        ) : isLoading || value == null ? (
          <div className="skeleton" style={{ width: 80, height: 44 }} />
        ) : (
          <div className="stat-value">{value.toLocaleString()}</div>
        )}
      </div>
      {hint && <div className="stat-hint">{hint}</div>}
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className={className}
        onClick={onClick}
        aria-expanded={expanded}
      >
        {content}
      </button>
    );
  }

  return <div className={className}>{content}</div>;
}
