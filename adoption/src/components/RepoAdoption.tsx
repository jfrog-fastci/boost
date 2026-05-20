import { useMemo, useState } from "react";

export interface RepoRow {
  repo: string;
  owner: string;
  spans: number;
  commands: number;
  ciSpans: number;
  ciCommands: number;
  conversations: number;
  users: number;
  workflows: number;
  lastWorkflow: string;
  lastSeen: string;
}

interface OrgRow {
  owner: string;
  repos: number;
  spans: number;
  commands: number;
  ciSpans: number;
  ciCommands: number;
  conversations: number;
  users: number;
  lastSeen: string;
  // Most recent repo within the org by last_seen — used as the
  // "last executed in" pointer when the focus card is collapsed.
  lastRepo: string;
}

interface RepoAdoptionProps {
  rows: RepoRow[];
}

// Sister widget to CompanyBreakdown that groups Boost usage by repo
// owner (the segment before the `/` in vcs.repository.name). Captures
// CI/CD utilization: even when boost doesn't yet have a session email
// it still records the repository it was invoked from, so this view
// catches projects/orgs that the email-based widget can't.
export function RepoAdoption({ rows }: RepoAdoptionProps) {
  const orgs = useMemo<OrgRow[]>(() => {
    const byOwner = new Map<string, OrgRow>();
    for (const r of rows) {
      if (!r.owner) continue;
      const prev = byOwner.get(r.owner);
      if (!prev) {
        byOwner.set(r.owner, {
          owner: r.owner,
          repos: 1,
          spans: r.spans,
          commands: r.commands,
          ciSpans: r.ciSpans,
          ciCommands: r.ciCommands,
          conversations: r.conversations,
          users: r.users,
          lastSeen: r.lastSeen,
          lastRepo: r.repo,
        });
      } else {
        prev.repos += 1;
        prev.spans += r.spans;
        prev.commands += r.commands;
        prev.ciSpans += r.ciSpans;
        prev.ciCommands += r.ciCommands;
        prev.conversations += r.conversations;
        // users from per-repo rows aren't strictly distinct across
        // repos; this is a reasonable upper bound for a sort key.
        prev.users += r.users;
        if (r.lastSeen > prev.lastSeen) {
          prev.lastSeen = r.lastSeen;
          prev.lastRepo = r.repo;
        }
      }
    }
    return Array.from(byOwner.values()).sort(
      (a, b) => b.commands - a.commands || b.spans - a.spans,
    );
  }, [rows]);

  const [selected, setSelected] = useState<string>("");
  const focus = selected === "" ? null : orgs.find((o) => o.owner === selected) ?? null;

  if (orgs.length === 0) {
    return (
      <div className="empty">
        No spans carried vcs.repository.name in this window.
      </div>
    );
  }

  const focusRepos = focus
    ? rows
        .filter((r) => r.owner === focus.owner)
        .sort((a, b) => b.commands - a.commands || b.spans - a.spans)
    : [];

  return (
    <div className="company-breakdown">
      <div className="company-controls">
        <label className="company-select-label" htmlFor="repo-org">
          Organization
        </label>
        <select
          id="repo-org"
          className="company-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">All organizations</option>
          {orgs.map((o) => (
            <option key={o.owner} value={o.owner}>
              {o.owner} · {o.repos} repos · {o.commands.toLocaleString()} cmds
            </option>
          ))}
        </select>
      </div>

      {focus && (
        <div className="company-focus">
          <div className="company-focus-head">
            <div>
              <div className="company-focus-eyebrow">Selected organization</div>
              <div className="company-focus-domain">{focus.owner}/</div>
            </div>
            <div className="company-focus-meta">
              <span className="pill">{focus.repos} repos</span>
              <span className="pill">
                {focus.conversations.toLocaleString()}{" "}
                {focus.conversations === 1 ? "conversation" : "conversations"}
              </span>
              <span className="pill">last seen {formatDateTime(focus.lastSeen)}</span>
            </div>
          </div>
          <div className="company-focus-grid">
            <FocusMetric
              label="CI commands"
              hint="Wrapped commands ran inside a workflow"
              value={focus.ciCommands}
              tone="indigo"
            />
            <FocusMetric
              label="All commands"
              hint="Wrapped commands across every invocation"
              value={focus.commands}
              tone="green"
            />
            <FocusMetric
              label="Total spans"
              hint="Any Boost span attributed to this org's repos"
              value={focus.spans}
              tone="slate"
            />
          </div>

          {focusRepos.length > 0 && (
            <div className="repo-detail">
              <div className="repo-detail-title">
                Repositories ({focusRepos.length})
              </div>
              <div className="repo-detail-table-wrap">
                <table className="repo-detail-table">
                  <thead>
                    <tr>
                      <th>Repository</th>
                      <th>Workflow</th>
                      <th className="num">Commands</th>
                      <th className="num">CI</th>
                      <th>Last execution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {focusRepos.map((r) => (
                      <tr key={r.repo}>
                        <td>
                          <span className="company-domain">{r.repo}</span>
                        </td>
                        <td>
                          {workflowLabel(r)}
                        </td>
                        <td className="num mono">
                          {r.commands.toLocaleString()}
                        </td>
                        <td className="num mono">
                          {r.ciCommands.toLocaleString()}
                        </td>
                        <td className="dim">
                          <time
                            dateTime={r.lastSeen}
                            title={r.lastSeen}
                          >
                            {formatDateTime(r.lastSeen)}
                          </time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <OrgTable orgs={orgs} highlight={focus?.owner ?? null} />
    </div>
  );
}

// gcQL `count_uniq(workflow.name)` always returns at least 1 because
// the empty bucket counts; we treat (workflows<=1, no last_workflow)
// as "no CI workflow recorded yet" so the column doesn't lie.
function workflowLabel(r: RepoRow): string {
  if (r.lastWorkflow) {
    if (r.workflows > 1) return `${r.lastWorkflow} +${r.workflows - 1}`;
    return r.lastWorkflow;
  }
  return "—";
}

function formatDateTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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

interface OrgTableProps {
  orgs: OrgRow[];
  highlight: string | null;
}

function OrgTable({ orgs, highlight }: OrgTableProps) {
  const max = Math.max(1, ...orgs.map((o) => o.spans));
  return (
    <div className="company-table-wrap">
      <table className="company-table">
        <thead>
          <tr>
            <th>Organization</th>
            <th className="num">Repos</th>
            <th className="num">CI cmds</th>
            <th>Activity</th>
            <th className="num">All cmds</th>
            <th className="num">Spans</th>
            <th>Last execution</th>
          </tr>
        </thead>
        <tbody>
          {orgs.map((o) => {
            const widthPct =
              o.spans === 0 ? 0 : Math.max(2, (o.spans / max) * 100);
            return (
              <tr
                key={o.owner}
                className={highlight === o.owner ? "is-highlighted" : ""}
              >
                <td>
                  <span className="company-domain">{o.owner}/</span>
                </td>
                <td className="num mono">{o.repos.toLocaleString()}</td>
                <td className="num mono">{o.ciCommands.toLocaleString()}</td>
                <td className="company-mix-cell">
                  {o.spans === 0 ? (
                    <span className="company-mix-empty">—</span>
                  ) : (
                    <div
                      className="company-mix"
                      style={{ width: `${widthPct}%` }}
                    >
                      <span
                        className="company-mix-agent"
                        style={{ flex: 1 }}
                        title={`${o.spans.toLocaleString()} spans`}
                      />
                    </div>
                  )}
                </td>
                <td className="num mono">{o.commands.toLocaleString()}</td>
                <td className="num mono strong">{o.spans.toLocaleString()}</td>
                <td className="dim">
                  <time dateTime={o.lastSeen} title={`${o.lastSeen}\nlast repo: ${o.lastRepo}`}>
                    {formatDateTime(o.lastSeen)}
                  </time>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
