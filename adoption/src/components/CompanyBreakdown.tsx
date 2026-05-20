import { useMemo, useState } from "react";

export interface CompanyRow {
  domain: string;
  // Whether `domain` is a real email domain (contains a `.`) or a
  // bare repo-owner discovered only via vcs.repository.name. Drives
  // the @-prefix vs /-suffix display so users can tell at a glance
  // which signal surfaced the row.
  isOwnerOnly: boolean;
  // Distinct *people* we've seen install Boost from this @domain
  // (count of distinct user.email values on terms_acceptance spans,
  // deduped across the Groundcover and Coralogix install feeds).
  installs: number;
  // Distinct masked session.user_email values from this @domain seen
  // on any boost span in the selected window. Note these IDs do NOT
  // necessarily match the install emails 1:1 — Cursor hook propagation
  // can use a different email than the user's git config (which is
  // what terms_acceptance records).
  activeUsers: number;
  // Subset of activeUsers whose hashed local part matches MaskEmail
  // of one of the install emails. This is the only ratio that can be
  // honestly compared to `installs` — everything else mixes two
  // attribution paths and looks artificially low.
  matchedUsers: number;
  // Repo activity attributed to this company via vcs.repository.name.
  // The owner segment is heuristically mapped to a @domain (e.g.
  // litt-security/monolitt → @litt.security). Surfaces companies that
  // are clearly active even when nobody ran `boost init` and
  // session.user_email never landed.
  repos: number;
  repoSpans: number;
  // Native `boost_command` spans (boost init / report / skill / query /
  // bug-report). Surfaced explicitly because companies often appear
  // here long before they wrap anything.
  nativeCommands: number;
  // Wrapped commands split into CI workflows vs agent invocations.
  ciCommands: number;
  agentCommands: number;
  wrappedCommands: number;
  conversations: number;
}

interface CompanyBreakdownProps {
  rows: CompanyRow[];
}

// Per-company drill-down rendered above the per-company table. The
// dropdown filters down to one @domain so adoption per customer is easy
// to read at a glance — CI commands on the left, agent commands on the
// right, total spanning the bottom.
// Render label: real email @domain vs bare repo-owner.
function companyLabel(row: { domain: string; isOwnerOnly: boolean }): string {
  return row.isOwnerOnly ? `${row.domain}/` : `@${row.domain}`;
}

export function CompanyBreakdown({ rows }: CompanyBreakdownProps) {
  const sorted = useMemo(
    // Wrapped commands first (active customers float up), then native
    // boost commands, then repo activity (catches orgs that only
    // surface via vcs.repository.name), then installs so companies
    // that have only just accepted terms still appear in the list.
    () =>
      [...rows].sort(
        (a, b) =>
          b.wrappedCommands - a.wrappedCommands ||
          b.nativeCommands - a.nativeCommands ||
          b.repoSpans - a.repoSpans ||
          b.installs - a.installs,
      ),
    [rows],
  );
  const [selected, setSelected] = useState<string>("");

  if (sorted.length === 0) {
    return (
      <div className="empty">
        No terms-acceptance or command spans landed in this window.
      </div>
    );
  }

  const focus =
    selected === "" ? null : sorted.find((r) => r.domain === selected) ?? null;

  return (
    <div className="company-breakdown">
      <div className="company-controls">
        <label className="company-select-label" htmlFor="company-domain">
          Company
        </label>
        <select
          id="company-domain"
          className="company-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">All companies</option>
          {sorted.map((r) => {
            const total = r.wrappedCommands + r.nativeCommands;
            return (
              <option key={r.domain} value={r.domain}>
                {companyLabel(r)} · {r.installs.toLocaleString()} installs ·{" "}
                {total.toLocaleString()} commands · {r.repos} repos
              </option>
            );
          })}
        </select>
      </div>

      {focus && (
        <div className="company-focus">
          <div className="company-focus-head">
            <div>
              <div className="company-focus-eyebrow">Selected company</div>
              <div className="company-focus-domain">{companyLabel(focus)}</div>
            </div>
            <div className="company-focus-meta">
              <span className="pill">
                {focus.installs.toLocaleString()}{" "}
                {focus.installs === 1 ? "install" : "installs"}
              </span>
              <span className="pill">
                {focus.activeUsers.toLocaleString()} active
              </span>
              <span className="pill">
                {focus.matchedUsers.toLocaleString()} matched
              </span>
              {focus.repos > 0 && (
                <span className="pill">
                  {focus.repos.toLocaleString()}{" "}
                  {focus.repos === 1 ? "repo" : "repos"} ·{" "}
                  {focus.repoSpans.toLocaleString()} spans
                </span>
              )}
              <span className="pill">
                {focus.conversations.toLocaleString()}{" "}
                {focus.conversations === 1 ? "conversation" : "conversations"}
              </span>
            </div>
          </div>
          <div className="company-focus-grid">
            <FocusMetric
              label="Native boost"
              hint="boost_command spans (init / report / skill / query / bug-report)"
              value={focus.nativeCommands}
              tone="slate"
            />
            <FocusMetric
              label="CI"
              hint="Wrapped commands run inside a GitHub Actions workflow"
              value={focus.ciCommands}
              tone="indigo"
            />
            <FocusMetric
              label="Agents (locally)"
              hint="Wrapped commands launched via Cursor / Claude Code on a dev machine"
              value={focus.agentCommands}
              tone="green"
            />
          </div>
        </div>
      )}

      <CompanyTable rows={sorted} highlight={focus?.domain ?? null} />
    </div>
  );
}

interface FocusMetricProps {
  label: string;
  hint: string;
  value: number;
  tone: "indigo" | "green" | "slate";
}

function FocusMetric({ label, hint, value, tone }: FocusMetricProps) {
  return (
    <div className={`company-focus-metric tone-${tone}`}>
      <div className="company-focus-metric-label">{label}</div>
      <div className="company-focus-metric-value">{value.toLocaleString()}</div>
      <div className="company-focus-metric-hint">{hint}</div>
    </div>
  );
}

interface CompanyTableProps {
  rows: CompanyRow[];
  highlight: string | null;
}

function CompanyTable({ rows, highlight }: CompanyTableProps) {
  const max = Math.max(
    1,
    ...rows.map((r) => r.wrappedCommands + r.nativeCommands),
  );
  return (
    <div className="company-table-wrap">
      <table className="company-table">
        <thead>
          <tr>
            <th>Company</th>
            <th className="num">Installs</th>
            <th className="num">Active</th>
            <th
              className="num"
              title="Active users whose hashed local part matches one of the install emails"
            >
              Matched
            </th>
            <th
              className="num"
              title="Repos attributed to this @domain via vcs.repository.name"
            >
              Repos
            </th>
            <th className="num">Native</th>
            <th>Mix</th>
            <th className="num">CI</th>
            <th className="num">Agent</th>
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const total = r.wrappedCommands + r.nativeCommands;
            const ciPct =
              r.wrappedCommands === 0 ? 0 : r.ciCommands / r.wrappedCommands;
            const agentPct =
              r.wrappedCommands === 0 ? 0 : r.agentCommands / r.wrappedCommands;
            const widthPct = total === 0 ? 0 : Math.max(2, (total / max) * 100);
            return (
              <tr
                key={r.domain}
                className={highlight === r.domain ? "is-highlighted" : ""}
              >
                <td>
                  <span className="company-domain">{companyLabel(r)}</span>
                </td>
                <td className="num mono">{r.installs.toLocaleString()}</td>
                <td className="num mono">{r.activeUsers.toLocaleString()}</td>
                <td className="num mono">
                  {r.matchedUsers.toLocaleString()}
                  {r.installs > 0 && (
                    <span className="company-pct">
                      {" "}
                      ({Math.round((r.matchedUsers / r.installs) * 100)}%)
                    </span>
                  )}
                </td>
                <td className="num mono">
                  {r.repos > 0 ? (
                    <span title={`${r.repoSpans.toLocaleString()} spans`}>
                      {r.repos.toLocaleString()}
                    </span>
                  ) : (
                    0
                  )}
                </td>
                <td className="num mono">
                  {r.nativeCommands.toLocaleString()}
                </td>
                <td className="company-mix-cell">
                  {r.wrappedCommands === 0 ? (
                    <span className="company-mix-empty">—</span>
                  ) : (
                    <div
                      className="company-mix"
                      style={{ width: `${widthPct}%` }}
                    >
                      <span
                        className="company-mix-ci"
                        style={{ flex: ciPct || 0.0001 }}
                        title={`CI ${(ciPct * 100).toFixed(0)}%`}
                      />
                      <span
                        className="company-mix-agent"
                        style={{ flex: agentPct || 0.0001 }}
                        title={`Agent ${(agentPct * 100).toFixed(0)}%`}
                      />
                    </div>
                  )}
                </td>
                <td className="num mono">{r.ciCommands.toLocaleString()}</td>
                <td className="num mono">
                  {r.agentCommands.toLocaleString()}
                </td>
                <td className="num mono strong">{total.toLocaleString()}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
