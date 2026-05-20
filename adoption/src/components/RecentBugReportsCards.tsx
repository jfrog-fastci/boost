/**
 * Card grid for individual `boost bug-report` spans (see `SKILLS_QUERIES.recentBugReports`).
 */

export type RecentBugReportRow = {
  reported_at: string;
  title: string;
  severity: string;
  description: string;
  errors: string;
  source_command: string;
  user_email: string;
};

function severityClass(severity: string): string {
  const s = severity.trim().toLowerCase();
  switch (s) {
    case "critical":
      return "bug-report-severity bug-report-severity--critical";
    case "high":
      return "bug-report-severity bug-report-severity--high";
    case "medium":
      return "bug-report-severity bug-report-severity--medium";
    case "low":
      return "bug-report-severity bug-report-severity--low";
    default:
      return "bug-report-severity bug-report-severity--unknown";
  }
}

function formatReportedAt(raw: unknown): string {
  if (raw == null) return "—";
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw > 1e15 ? raw / 1_000_000 : raw;
    return new Date(ms).toLocaleString();
  }
  const s = String(raw).trim();
  if (s === "") return "—";
  const n = Number(s);
  if (Number.isFinite(n)) {
    const ms = n > 1e15 ? n / 1_000_000 : n;
    return new Date(ms).toLocaleString();
  }
  return new Date(s).toLocaleString();
}

function fallbackStr(v: unknown, empty: string): string {
  const s = v == null ? "" : String(v).trim();
  return s.length > 0 ? s : empty;
}

function parseErrors(raw: string): { items: string[]; displayRaw: boolean } {
  const t = raw.trim();
  if (t === "" || t === "unknown") return { items: [], displayRaw: false };
  try {
    const parsed: unknown = JSON.parse(t);
    if (Array.isArray(parsed)) {
      return {
        items: parsed.map((x) => String(x)).filter((x) => x.length > 0),
        displayRaw: false,
      };
    }
    return { items: [], displayRaw: true };
  } catch {
    /* fall through */
  }
  return { items: [], displayRaw: true };
}

function sourceLabel(cmd: string): string {
  const c = cmd.trim();
  if (c === "" || c === "unknown") return "from boost skill";
  return `from ${c}`;
}

interface RecentBugReportsCardsProps {
  rows: RecentBugReportRow[];
}

export default function RecentBugReportsCards({ rows }: RecentBugReportsCardsProps) {
  if (rows.length === 0) {
    return (
      <div className="bug-report-cards-grid">
        <p className="muted bug-report-cards-empty">No bug reports in this window.</p>
      </div>
    );
  }

  return (
    <div className="bug-report-cards-grid">
      {rows.map((row, i) => {
        const title = fallbackStr(row.title, "(untitled bug)");
        const severity = fallbackStr(row.severity, "unknown");
        const description = fallbackStr(row.description, "—");
        const sourceCmd = fallbackStr(row.source_command, "unknown");
        const email = fallbackStr(row.user_email, "unknown");
        const { items, displayRaw } = parseErrors(row.errors ?? "");
        const showChips = items.length > 0;
        const maxShow = 3;
        const shown = showChips ? items.slice(0, maxShow) : [];
        const more = showChips ? Math.max(0, items.length - maxShow) : 0;

        return (
          <article
            key={`${row.reported_at}-${title}-${i}`}
            className="bug-report-card"
            aria-label={`Bug report: ${title}`}
          >
            <div className="bug-report-card-head">
              <span className={severityClass(severity)}>{severity}</span>
              <time className="bug-report-card-time muted nowrap" dateTime={String(row.reported_at)}>
                {formatReportedAt(row.reported_at)}
              </time>
            </div>
            <h3 className="bug-report-card-title" title={title}>
              {title}
            </h3>
            <p className="bug-report-card-source muted">{sourceLabel(sourceCmd)}</p>
            <p className="bug-report-card-desc muted" title={description}>
              {description}
            </p>
            <div className="bug-report-card-errors">
              {showChips ? (
                <>
                  {shown.map((err, j) => (
                    <span key={`${j}-${err.slice(0, 24)}`} className="pill bug-report-error-chip" title={err}>
                      {err.length > 48 ? `${err.slice(0, 45)}…` : err}
                    </span>
                  ))}
                  {more > 0 ? <span className="muted bug-report-more">+{more} more</span> : null}
                </>
              ) : displayRaw ? (
                <span className="mono-snippet muted" title={row.errors}>
                  {row.errors}
                </span>
              ) : null}
            </div>
            <p className="bug-report-card-user mono-snippet muted">{email}</p>
          </article>
        );
      })}
    </div>
  );
}
