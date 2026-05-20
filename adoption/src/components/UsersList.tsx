export interface UserRow {
  email: string;
  source: string;
  latestVersion: string;
  acceptances: number;
  firstSeen: string;
  lastSeen: string;
}

interface UsersListProps {
  rows: UserRow[];
  isLoading?: boolean;
  error?: Error | null;
  query: string;
}

// Drill-down panel that lists every user.email behind the "Unique Users"
// stat. Shown when the user clicks the stat card.
export function UsersList({ rows, isLoading, error, query }: UsersListProps) {
  return (
    <section className="users-list" aria-label="Boost users">
      <div className="users-list-head">
        <div>
          <div className="users-list-title">Users in this window</div>
          <div className="users-list-desc">
            One row per distinct user.email seen on a terms_acceptance
            span. Newest install on top.
          </div>
        </div>
        {!isLoading && !error && (
          <span className="users-list-count">{rows.length} users</span>
        )}
      </div>

      {error ? (
        <div className="error" style={{ margin: 0 }}>
          {error.message}
        </div>
      ) : isLoading ? (
        <div className="skeleton" style={{ height: 160, borderRadius: 10 }} />
      ) : rows.length === 0 ? (
        <div className="empty">No users in this window.</div>
      ) : (
        <div className="users-table-wrap">
          <table className="users-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Source</th>
                <th>Latest version</th>
                <th className="num">Accepts</th>
                <th>First seen</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.email}>
                  <td>
                    <a
                      href={`mailto:${r.email}`}
                      className="users-email"
                      title={r.email}
                    >
                      {r.email}
                    </a>
                  </td>
                  <td>
                    <span className="pill">{r.source || "—"}</span>
                  </td>
                  <td className="mono">{r.latestVersion || "—"}</td>
                  <td className="num mono">{r.acceptances}</td>
                  <td className="dim">{formatRelative(r.firstSeen)}</td>
                  <td className="dim">{formatRelative(r.lastSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="users-list-query">
        <summary>Show query</summary>
        <pre className="query-block" style={{ margin: "10px 0 0" }}>
          {query}
        </pre>
      </details>
    </section>
  );
}

// Compact relative-time formatter (e.g. "3d ago", "5h ago"). Falls back
// to a short date for anything older than 30 days so the column stays
// narrow regardless of window size.
function formatRelative(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diffMs = Date.now() - t;
  const sec = Math.round(diffMs / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
