import { useMemo, useState } from "react";

export interface UnsupportedCommand {
  cmd: string;
  runs: number;
  lastSeen: string;
}

export interface CompanyCoverageRow {
  domain: string;
  wrappedCommands: number;
  delegatedCommands: number;
  totalCommands: number;
  // wrapped / (wrapped + delegated). Null when totalCommands is 0.
  coveragePct: number | null;
  // (before - after) / before across wrapped runs. Null when this
  // company has no wrapped runs with byte attrs (delegated paths and
  // CX rows don't record bytes today).
  savingPct: number | null;
  beforeBytes: number;
  afterBytes: number;
  unsupportedCommands: UnsupportedCommand[];
}

export interface GlobalUnsupportedCommand {
  cmd: string;
  // display label — usually basename(cmd), so a noisy absolute path
  // like `/Users/.../venv/bin/python` reads as `python` in the chip.
  // hover tooltip still shows the raw cmd.
  display: string;
  runs: number;
  repos: number;
  companies: number;
  lastSeen: string;
}

export interface UnsupportedByRepoRow {
  cmd: string;
  display: string;
  repo: string;
  owner: string;
  runs: number;
  lastSeen: string;
}

// Cross-type per-(repo, cmd-or-op) row used by the per-company focus
// card to surface ANY activity in repos owned by the company, not just
// delegated. Powers the "Repo-owner attribution" panel that shows
// wrapped commands and native `boost report` invocations alongside
// the existing unsupported list.
export interface CommandsByRepoRow {
  // 'wrapped_command' | 'delegated' | 'boost_command' | 'report_command' | …
  type: string;
  // Display label — cmd.name when present, otherwise the span name
  // (e.g. "boost report"). Caller is responsible for picking the best
  // label, this is what the chip will show verbatim.
  cmd: string;
  // Raw cmd.name if we had one; surfaced as the tooltip rawCmd.
  rawCmd?: string;
  repo: string;
  owner: string;
  runs: number;
  lastSeen: string;
}

interface CommandCoverageProps {
  rows: CompanyCoverageRow[];
  globalUnsupported: GlobalUnsupportedCommand[];
  unsupportedByRepo: UnsupportedByRepoRow[];
  // Per-company "all command activity in repos owned by this @domain"
  // feed. Optional so existing callers compile; the company focus
  // card hides the panel when nothing matches.
  commandsByRepo?: CommandsByRepoRow[];
}

// Sibling of CompanyBreakdown. The Company widget answers "who's
// using Boost"; this one answers "where are we leaving tokens on the
// table". Layout mirrors the company widget so it feels familiar:
// a dropdown, a focus card, and a sortable per-company table.
export function CommandCoverage({
  rows,
  globalUnsupported,
  unsupportedByRepo,
  commandsByRepo = [],
}: CommandCoverageProps) {
  // Worst offenders float up: companies with the most unsupported
  // runs first, then by total command volume so quiet customers
  // don't drown out the noisy ones with the same coverage %.
  const sorted = useMemo(
    () =>
      [...rows].sort(
        (a, b) =>
          b.delegatedCommands - a.delegatedCommands ||
          b.totalCommands - a.totalCommands,
      ),
    [rows],
  );

  const [selected, setSelected] = useState<string>("");

  if (sorted.length === 0 && globalUnsupported.length === 0) {
    return (
      <div className="empty">
        No commands attributable to a @domain in this window.
      </div>
    );
  }

  const focus =
    selected === "" ? null : sorted.find((r) => r.domain === selected) ?? null;

  return (
    <div className="company-breakdown">
      <div className="company-controls">
        <label className="company-select-label" htmlFor="coverage-domain">
          Company
        </label>
        <select
          id="coverage-domain"
          className="company-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">All companies</option>
          {sorted.map((r) => (
            <option key={r.domain} value={r.domain}>
              {r.domain} · {r.delegatedCommands.toLocaleString()} unsupported ·{" "}
              {r.coveragePct == null
                ? "no commands"
                : `${(r.coveragePct * 100).toFixed(0)}% coverage`}
            </option>
          ))}
        </select>
      </div>

      {focus === null ? (
        <GlobalFocus rows={globalUnsupported} />
      ) : (
        <CompanyFocus
          row={focus}
          unsupportedByRepo={unsupportedByRepo}
          commandsByRepo={commandsByRepo}
        />
      )}

      <CoverageTable rows={sorted} highlight={focus?.domain ?? null} />
    </div>
  );
}

function GlobalFocus({ rows }: { rows: GlobalUnsupportedCommand[] }) {
  if (rows.length === 0) {
    return (
      <div className="company-focus">
        <div className="company-focus-head">
          <div>
            <div className="company-focus-eyebrow">Top unsupported commands</div>
            <div className="company-focus-domain">All companies</div>
          </div>
        </div>
        <div className="empty" style={{ paddingTop: 0 }}>
          No delegated spans in this window — every Boost invocation
          hit a supported path.
        </div>
      </div>
    );
  }
  // Cap the chip list so a long tail of one-off cmd.names doesn't
  // make the focus card wall-of-text. Anything past the cap is
  // available via the per-company drill-down.
  const top = rows.slice(0, 24);
  const remainder = rows.length - top.length;
  return (
    <div className="company-focus">
      <div className="company-focus-head">
        <div>
          <div className="company-focus-eyebrow">Top unsupported commands</div>
          <div className="company-focus-domain">All companies</div>
        </div>
        <div className="company-focus-meta">
          <span className="pill">{rows.length} distinct commands</span>
          <span className="pill">
            {rows.reduce((s, r) => s + r.runs, 0).toLocaleString()} total runs
          </span>
        </div>
      </div>
      <div className="unsupp-chips">
        {top.map((r) => (
          <UnsupportedChip
            key={r.cmd}
            cmd={r.display}
            rawCmd={r.cmd}
            runs={r.runs}
            sub={`${r.repos} ${r.repos === 1 ? "repo" : "repos"}`}
            lastSeen={r.lastSeen}
          />
        ))}
        {remainder > 0 && (
          <span className="unsupp-more">+{remainder} more</span>
        )}
      </div>
    </div>
  );
}

function CompanyFocus({
  row,
  unsupportedByRepo,
  commandsByRepo,
}: {
  row: CompanyCoverageRow;
  unsupportedByRepo: UnsupportedByRepoRow[];
  commandsByRepo: CommandsByRepoRow[];
}) {
  // Heuristic: match repo owners whose name shares the SLD (or any
  // hyphen-separated prefix) of the company domain. Catches
  // jfrog.com ↔ JFROG / jfrog / jfrog-fastci, audiocodes.com ↔
  // audiocodes etc. Misses do nothing — the user just sees an empty
  // "matched repos" section, which is honest.
  const alias = (row.domain.split(".")[0] ?? "").toLowerCase();
  const matched = useMemo(() => {
    if (!alias) return [];
    return unsupportedByRepo
      .filter((r) => r.owner.toLowerCase().includes(alias))
      .sort((a, b) => b.runs - a.runs);
  }, [alias, unsupportedByRepo]);

  // Same heuristic, but across ALL command activity (wrapped + native
  // + delegated). This is the panel that surfaces the @litt.security
  // `boost report` / `boost report` child spans the dashboard would
  // otherwise drop because they lack session.user_email — see the
  // motivating example in the queries.ts comment.
  const matchedAll = useMemo(() => {
    if (!alias) return [];
    return commandsByRepo
      .filter((r) => r.owner.toLowerCase().includes(alias))
      .sort((a, b) => b.runs - a.runs);
  }, [alias, commandsByRepo]);

  return (
    <div className="company-focus">
      <div className="company-focus-head">
        <div>
          <div className="company-focus-eyebrow">Selected company</div>
          <div className="company-focus-domain">@{row.domain}</div>
        </div>
        <div className="company-focus-meta">
          <span className="pill">
            {row.totalCommands.toLocaleString()} commands
          </span>
          <span className="pill">
            {row.delegatedCommands.toLocaleString()} unsupported
          </span>
        </div>
      </div>
      <div className="company-focus-grid">
        <FocusMetric
          label="Wrapped"
          hint="Supported tools where Boost ran a filter"
          value={row.wrappedCommands.toLocaleString()}
          tone="indigo"
        />
        <FocusMetric
          label="Delegated"
          hint="Passed straight through to PATH (no filter today)"
          value={row.delegatedCommands.toLocaleString()}
          tone="green"
        />
        <FocusMetric
          label="Coverage"
          hint="Wrapped share of all command activity"
          value={
            row.coveragePct == null ? "—" : `${(row.coveragePct * 100).toFixed(1)}%`
          }
          tone="slate"
        />
        <FocusMetric
          label="Saving"
          hint="Stdout token savings across wrapped runs"
          value={
            row.savingPct == null ? "—" : `${(row.savingPct * 100).toFixed(1)}%`
          }
          tone="slate"
        />
      </div>
      {row.unsupportedCommands.length > 0 && (
        <div className="repo-detail">
          <div className="repo-detail-title">
            Unsupported commands attributed to @{row.domain} via session
            email
          </div>
          <div className="unsupp-chips">
            {row.unsupportedCommands.map((c) => (
              <UnsupportedChip
                key={c.cmd}
                cmd={basename(c.cmd)}
                rawCmd={c.cmd}
                runs={c.runs}
                lastSeen={c.lastSeen}
              />
            ))}
          </div>
        </div>
      )}
      <RepoActivityPanel
        domain={row.domain}
        matchedAll={matchedAll}
      />
      <div className="repo-detail">
        <div className="repo-detail-title">
          Heuristic: unsupported commands run in repos owned by &lsquo;
          {row.domain.split(".")[0]}&rsquo;
          {matched.length > 0 ? (
            <span className="repo-detail-note">
              {" "}
              ({matched.length}{" "}
              {matched.length === 1 ? "match" : "matches"})
            </span>
          ) : null}
        </div>
        {matched.length === 0 ? (
          <div className="empty" style={{ paddingTop: 0 }}>
            No repos with an owner matching this domain emitted a
            delegated command in this window.
          </div>
        ) : (
          <div className="unsupp-chips">
            {matched.slice(0, 30).map((r) => (
              <UnsupportedChip
                key={`${r.repo}::${r.cmd}`}
                cmd={r.display}
                rawCmd={r.cmd}
                runs={r.runs}
                sub={r.repo}
                lastSeen={r.lastSeen}
              />
            ))}
            {matched.length > 30 && (
              <span className="unsupp-more">+{matched.length - 30} more</span>
            )}
          </div>
        )}
      </div>
      {row.unsupportedCommands.length === 0 &&
        matched.length === 0 &&
        matchedAll.length === 0 && (
          <div className="empty" style={{ paddingTop: 0 }}>
            No commands recorded for this company in this window — no
            session email matched and no repo owner attribution hit
            either.
          </div>
        )}
    </div>
  );
}

// New panel that surfaces ALL command activity (wrapped + native +
// delegated + report children) in repos whose owner matches the
// company alias. Without this, customers like @litt.security look
// like they only ran 1 pnpm because the rest of their activity
// (`boost report` runs etc.) doesn't carry session.user_email and
// got dropped by the unsupported-only heuristic. Chips group by
// span type so it's obvious at a glance what kind of activity we're
// surfacing.
function RepoActivityPanel({
  domain,
  matchedAll,
}: {
  domain: string;
  matchedAll: CommandsByRepoRow[];
}) {
  if (matchedAll.length === 0) return null;

  // Group by span.type so chips for `wrapped`/`native`/`delegated`/
  // `report` render together — easier to read than a flat alpha sort.
  const groups = useMemo(() => {
    const order = [
      "wrapped_command",
      "boost_command",
      "delegated",
      "report_command",
    ];
    const byType = new Map<string, CommandsByRepoRow[]>();
    for (const r of matchedAll) {
      const arr = byType.get(r.type) ?? [];
      arr.push(r);
      byType.set(r.type, arr);
    }
    return Array.from(byType.entries()).sort(
      ([a], [b]) => order.indexOf(a) - order.indexOf(b),
    );
  }, [matchedAll]);

  const TYPE_LABEL: Record<string, string> = {
    wrapped_command: "Wrapped",
    boost_command: "Native (boost <sub>)",
    delegated: "Delegated (passthrough)",
    report_command: "Report children",
    command: "Wrapped (legacy)",
  };

  const totalRuns = matchedAll.reduce((s, r) => s + r.runs, 0);
  return (
    <div className="repo-detail">
      <div className="repo-detail-title">
        All command activity in repos owned by &lsquo;
        {domain.split(".")[0]}&rsquo;
        <span className="repo-detail-note">
          {" "}
          ({totalRuns.toLocaleString()}{" "}
          {totalRuns === 1 ? "run" : "runs"} across{" "}
          {matchedAll.length}{" "}
          {matchedAll.length === 1 ? "cmd" : "cmds"})
        </span>
      </div>
      {groups.map(([type, rows]) => (
        <div key={type} className="repo-type-group">
          <div className="repo-type-label">{TYPE_LABEL[type] ?? type}</div>
          <div className="unsupp-chips">
            {rows.slice(0, 30).map((r) => (
              <UnsupportedChip
                key={`${type}::${r.repo}::${r.cmd}`}
                cmd={r.cmd}
                rawCmd={r.rawCmd ?? r.cmd}
                runs={r.runs}
                sub={r.repo}
                lastSeen={r.lastSeen}
              />
            ))}
            {rows.length > 30 && (
              <span className="unsupp-more">+{rows.length - 30} more</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

interface FocusMetricProps {
  label: string;
  hint: string;
  value: string;
  tone: "indigo" | "green" | "slate";
}

function FocusMetric({ label, hint, value, tone }: FocusMetricProps) {
  return (
    <div className={`company-focus-metric tone-${tone}`}>
      <div className="company-focus-metric-label">{label}</div>
      <div className="company-focus-metric-value">{value}</div>
      <div className="company-focus-metric-hint">{hint}</div>
    </div>
  );
}

function UnsupportedChip({
  cmd,
  rawCmd,
  runs,
  sub,
  lastSeen,
}: {
  cmd: string;
  rawCmd?: string;
  runs: number;
  sub?: string;
  lastSeen?: string;
}) {
  const tooltip = [
    rawCmd && rawCmd !== cmd ? rawCmd : null,
    `${runs} ${runs === 1 ? "run" : "runs"}`,
    sub,
    lastSeen ? `last ${formatDateTime(lastSeen)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className="unsupp-chip" title={tooltip}>
      <span className="unsupp-chip-cmd">{cmd}</span>
      <span className="unsupp-chip-meta">
        {runs}
        {sub ? ` · ${sub}` : ""}
      </span>
    </span>
  );
}

// Normalize a delegated cmd.name to its display form. The CLI sets
// cmd.name to the resolved binary path (cli/execute.go), so tools
// invoked through a venv come through as `/Users/.../venv/bin/python`
// which makes the chip wall-of-text — strip everything before the
// last `/` so the chip reads as `python`. Hover tooltip keeps the
// raw path so the user can still grok the env.
function basename(cmd: string): string {
  if (!cmd) return cmd;
  const i = cmd.lastIndexOf("/");
  return i < 0 ? cmd : cmd.slice(i + 1);
}

interface CoverageTableProps {
  rows: CompanyCoverageRow[];
  highlight: string | null;
}

function CoverageTable({ rows, highlight }: CoverageTableProps) {
  return (
    <div className="company-table-wrap">
      <table className="company-table">
        <thead>
          <tr>
            <th>Company</th>
            <th className="num">Cmds</th>
            <th className="num">Wrapped</th>
            <th className="num">Delegated</th>
            <th className="num">Coverage</th>
            <th className="num">Saving</th>
            <th>Top unsupported</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const low = r.coveragePct != null && r.coveragePct < 0.5;
            const className = [
              highlight === r.domain ? "is-highlighted" : "",
              low ? "coverage-row-attention" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <tr key={r.domain} className={className}>
                <td>
                  <span className="company-domain">@{r.domain}</span>
                </td>
                <td className="num mono">
                  {r.totalCommands.toLocaleString()}
                </td>
                <td className="num mono">
                  {r.wrappedCommands.toLocaleString()}
                </td>
                <td className="num mono">
                  {r.delegatedCommands.toLocaleString()}
                </td>
                <td className="num mono">
                  {r.coveragePct == null
                    ? "—"
                    : `${(r.coveragePct * 100).toFixed(0)}%`}
                </td>
                <td className="num mono">
                  {r.savingPct == null
                    ? "—"
                    : `${(r.savingPct * 100).toFixed(0)}%`}
                </td>
                <td className="company-mix-cell">
                  {r.unsupportedCommands.length === 0 ? (
                    <span className="company-mix-empty">—</span>
                  ) : (
                    <div className="unsupp-chips unsupp-chips-inline">
                      {r.unsupportedCommands.slice(0, 3).map((c) => (
                        <UnsupportedChip
                          key={c.cmd}
                          cmd={basename(c.cmd)}
                          rawCmd={c.cmd}
                          runs={c.runs}
                          lastSeen={c.lastSeen}
                        />
                      ))}
                      {r.unsupportedCommands.length > 3 && (
                        <span className="unsupp-more">
                          +{r.unsupportedCommands.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function formatDateTime(iso: string): string {
  if (!iso) return "";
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
