import { useMemo } from "react";
import type { AdoptionRange } from "../api/groundcover";
import { SKILLS_QUERIES } from "../api/skillsQueries";
import { Widget } from "../components/Widget";
import { StatCard } from "../components/StatCard";
import { BarList, type BarListItem } from "../components/BarList";
import { SkillsVolumeChart, type SkillVolumePoint } from "../components/SkillsVolumeChart";
import {
  BugReportsDailyChart,
  type BugReportsDailyPoint,
} from "../components/BugReportsDailyChart";
import RecentBugReportsCards, {
  type RecentBugReportRow,
} from "../components/RecentBugReportsCards";
import { useGroundcoverQuery } from "../hooks/useGroundcover";
import { toBucketISODate } from "../utils/time";

interface SkillsPageProps {
  range: AdoptionRange;
  rangeLabel: string;
}

interface DayRow {
  day: string | number;
  invocations: number;
}

interface TotalsRow {
  runs?: number | null;
}

interface BugSeverityRow {
  severity?: string | null;
  reports: number;
}

interface BugTitleRow {
  title?: string | null;
  severity?: string | null;
  reports: number;
  last_seen?: string | number | null;
}

interface BugDaySeverityRow {
  day?: string | number | null;
  severity?: string | null;
  reports: number;
}

const SEVERITY_KEYS = ["critical", "high", "medium", "low", "unknown"] as const;
type SeverityKey = (typeof SEVERITY_KEYS)[number];

function asSeverityKey(s?: string | null): SeverityKey {
  const v = (s ?? "").trim().toLowerCase();
  return (SEVERITY_KEYS as readonly string[]).includes(v) ? (v as SeverityKey) : "unknown";
}

interface SurfaceRow {
  surface?: string | null;
  runs: number;
}

interface ConversationRow {
  conversations?: number | null;
}

interface ModeRow {
  mode?: string | null;
  runs: number;
}

interface UserAgentRow {
  user?: string | null;
  agent?: string | null;
  runs: number;
  skill_runs?: number | null;
  query_runs?: number | null;
  last_seen?: string | number | null;
}

interface UserCountRow {
  users?: number | null;
}

interface TopUserRow {
  user?: string | null;
  runs: number;
  skill_runs?: number | null;
  query_runs?: number | null;
}

interface UserCoverageRow {
  runs?: number | null;
  identified_runs?: number | null;
}

export function SkillsPage({ range, rangeLabel }: SkillsPageProps) {
  const skillDaily = useGroundcoverQuery<DayRow>("skillsSkillDaily", SKILLS_QUERIES.skillInvocationsByDay, range);
  const queryDaily = useGroundcoverQuery<DayRow>("skillsQueryDaily", SKILLS_QUERIES.queryInvocationsByDay, range);
  const skillTotal = useGroundcoverQuery<TotalsRow>("skillsSkillTotal", SKILLS_QUERIES.skillTotal, range);
  const queryTotal = useGroundcoverQuery<TotalsRow>("skillsQueryTotal", SKILLS_QUERIES.queryTotal, range);
  const bugReportTotal = useGroundcoverQuery<TotalsRow>("skillsBugReportTotal", SKILLS_QUERIES.bugReportTotal, range);
  const bugSeverity = useGroundcoverQuery<BugSeverityRow>(
    "skillsBugSeverity",
    SKILLS_QUERIES.bugReportsBySeverity,
    range,
  );
  const bugTitles = useGroundcoverQuery<BugTitleRow>("skillsBugTitles", SKILLS_QUERIES.bugReportsByTitle, range);
  const bugReportsBySeverityDay = useGroundcoverQuery<BugDaySeverityRow>(
    "skillsBugReportsByDaySeverity",
    SKILLS_QUERIES.bugReportsByDaySeverity,
    range,
  );
  const bugReportUsers = useGroundcoverQuery<UserCountRow>(
    "skillsBugReportDistinctUsers",
    SKILLS_QUERIES.bugReportDistinctUsers,
    range,
  );
  const recentBugReports = useGroundcoverQuery(
    "skillsRecentBugReports",
    SKILLS_QUERIES.recentBugReports,
    range,
  );
  const topSurfaces = useGroundcoverQuery<SurfaceRow>("skillsTopSurfaces", SKILLS_QUERIES.topSurfaces, range);
  const skillConvs = useGroundcoverQuery<ConversationRow>(
    "skillsSkillConvs",
    SKILLS_QUERIES.skillDistinctConversations,
    range,
  );
  const queryConvs = useGroundcoverQuery<ConversationRow>(
    "skillsQueryConvs",
    SKILLS_QUERIES.queryDistinctConversations,
    range,
  );
  const queryModes = useGroundcoverQuery<ModeRow>("skillsQueryModes", SKILLS_QUERIES.queryModeBreakdown, range);
  const usersAgents = useGroundcoverQuery<UserAgentRow>(
    "skillsUsersAgents",
    SKILLS_QUERIES.usersWithAgentType,
    range,
  );
  const skillUsers = useGroundcoverQuery<UserCountRow>(
    "skillsSkillDistinctUsers",
    SKILLS_QUERIES.skillDistinctUsers,
    range,
  );
  const queryUsers = useGroundcoverQuery<UserCountRow>(
    "skillsQueryDistinctUsers",
    SKILLS_QUERIES.queryDistinctUsers,
    range,
  );
  const topUsers = useGroundcoverQuery<TopUserRow>("skillsTopUsers", SKILLS_QUERIES.topUsers, range);
  const userCoverage = useGroundcoverQuery<UserCoverageRow>(
    "skillsUserCoverage",
    SKILLS_QUERIES.userEmailCoverage,
    range,
  );

  const mergedVolume = useMemo<SkillVolumePoint[]>(() => {
    const skillMap = new Map<string, number>();
    const queryMap = new Map<string, number>();

    if (skillDaily.data) {
      for (const r of skillDaily.data) {
        if (r.day != null)
          skillMap.set(toBucketISODate(r.day), Number(r.invocations) || 0);
      }
    }
    if (queryDaily.data) {
      for (const r of queryDaily.data) {
        if (r.day != null)
          queryMap.set(toBucketISODate(r.day), Number(r.invocations) || 0);
      }
    }

    const daysSet = new Set<string>([...skillMap.keys(), ...queryMap.keys()]);
    const days = [...daysSet].sort((a, b) => a.localeCompare(b));
    return days.map((day) => ({
      day,
      bundledSkill: skillMap.get(day) ?? 0,
      boostQuery: queryMap.get(day) ?? 0,
    }));
  }, [skillDaily.data, queryDaily.data]);

  const surfaceItems = useMemo<BarListItem[]>(() => {
    if (!topSurfaces.data) return [];
    return topSurfaces.data
      .filter((r) => r.surface)
      .map((r) => ({ label: r.surface!, value: Number(r.runs) || 0 }));
  }, [topSurfaces.data]);

  const modeItems = useMemo<BarListItem[]>(() => {
    if (!queryModes.data) return [];
    return queryModes.data
      .filter((r) => r.mode)
      .map((r) => ({ label: r.mode!, value: Number(r.runs) || 0 }));
  }, [queryModes.data]);

  const bugDailyPoints = useMemo<BugReportsDailyPoint[]>(() => {
    if (!bugReportsBySeverityDay.data) return [];
    // (day -> severity -> count) so each (day, severity) row from the query
    // accumulates into the right bucket. The pivot also tolerates the
    // store returning multiple rows for the same pair (rare, but harmless
    // to add).
    const byDay = new Map<string, Record<SeverityKey, number>>();
    for (const r of bugReportsBySeverityDay.data) {
      if (r.day == null) continue;
      const day = toBucketISODate(r.day);
      const sev = asSeverityKey(r.severity);
      const bucket =
        byDay.get(day) ??
        ({ critical: 0, high: 0, medium: 0, low: 0, unknown: 0 } as Record<SeverityKey, number>);
      bucket[sev] = (bucket[sev] ?? 0) + (Number(r.reports) || 0);
      byDay.set(day, bucket);
    }
    const days = [...byDay.keys()].sort((a, b) => a.localeCompare(b));
    return days.map((day) => {
      const b = byDay.get(day)!;
      const total = b.critical + b.high + b.medium + b.low + b.unknown;
      return { day, ...b, total };
    });
  }, [bugReportsBySeverityDay.data]);

  const bugSeverityItems = useMemo<BarListItem[]>(() => {
    if (!bugSeverity.data) return [];
    return bugSeverity.data
      .filter((r) => r.severity)
      .map((r) => ({ label: r.severity!, value: Number(r.reports) || 0 }));
  }, [bugSeverity.data]);

  const bugTitleRows = useMemo(() => {
    if (!bugTitles.data) return [];
    return bugTitles.data.map((r, i) => ({
      idx: i + 1,
      title: r.title && r.title.length > 0 ? r.title : "(untitled bug)",
      severity: r.severity && r.severity.length > 0 ? r.severity : "unknown",
      reports: Number(r.reports) || 0,
      lastSeen: r.last_seen != null ? toBucketISODate(r.last_seen) : "",
    }));
  }, [bugTitles.data]);

  const userAgentRows = useMemo(() => {
    if (!usersAgents.data) return [];
    return usersAgents.data
      .filter((r) => r.user)
      .map((r, i) => ({
        idx: i + 1,
        user: r.user!,
        agent: r.agent && r.agent.length > 0 ? r.agent : "unknown",
        runs: Number(r.runs) || 0,
        skillRuns: Number(r.skill_runs) || 0,
        queryRuns: Number(r.query_runs) || 0,
        lastSeen: r.last_seen != null ? toBucketISODate(r.last_seen) : "",
      }));
  }, [usersAgents.data]);

  const topUserItems = useMemo<BarListItem[]>(() => {
    if (!topUsers.data) return [];
    return topUsers.data
      .filter((r) => r.user)
      .map((r) => ({ label: r.user!, value: Number(r.runs) || 0 }));
  }, [topUsers.data]);

  const domainItems = useMemo<BarListItem[]>(() => {
    if (!topUsers.data) return [];
    const counts = new Map<string, number>();
    for (const r of topUsers.data) {
      if (!r.user) continue;
      const at = r.user.lastIndexOf("@");
      if (at < 0) continue;
      const domain = r.user.slice(at + 1).toLowerCase();
      if (!domain) continue;
      counts.set(domain, (counts.get(domain) ?? 0) + (Number(r.runs) || 0));
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([label, value]) => ({ label, value }));
  }, [topUsers.data]);

  const bundleLoading = skillDaily.isLoading || queryDaily.isLoading;

  return (
    <main>
      <section className="story-block" aria-label="Skills overview">
        <h2 className="story-title">Bundled skill &amp; query analytics CLI</h2>
        <p className="story-body">
          <code>boost skill</code> publishes one bundled instruction surface (no distinct skill identifiers in
          telemetry yet). <code>boost query</code> emits one span per SQLite inspection;{" "}
          <code>cmd.line</code> holds argv including SQL. Failure flows fire{" "}
          <code>boost bug-report</code> with structured payload tags — see the dedicated
          bug-report section below. Use <code>span.type=boost_command</code>, gcQL{" "}
          <code>span.name</code> prefixes, and tags from{" "}
          <code>docs/trace-spans/boost-skill.md</code>,{" "}
          <code>docs/trace-spans/boost-query.md</code>, and{" "}
          <code>docs/trace-spans/boost-bug-report.md</code>.
        </p>
        <p className="story-body muted">
          Time window: <strong>{rangeLabel}</strong>. Values are OTLP-derived; treat duration percentiles as
          approximate ingest units (shown in ms assuming nanoseconds).
        </p>
      </section>

      <div className="stat-row">
        <StatCard
          label="boost skill runs"
          value={pickAggNumber(skillTotal.data as Record<string, unknown>[], "runs")}
          hint={`Distinct bundled-skill lookups · ${rangeLabel}`}
          isLoading={skillTotal.isLoading}
          error={skillTotal.error as Error | null}
        />
        <StatCard
          label="boost query runs"
          value={pickAggNumber(queryTotal.data as Record<string, unknown>[], "runs")}
          hint={`SQLite read-only inspections · ${rangeLabel}`}
          isLoading={queryTotal.isLoading}
          error={queryTotal.error as Error | null}
        />
        <StatCard
          label="bugs reported"
          value={pickAggNumber(bugReportTotal.data as Record<string, unknown>[], "runs")}
          hint={`Auto boost bug-report runs · ${rangeLabel}`}
          isLoading={bugReportTotal.isLoading}
          error={bugReportTotal.error as Error | null}
        />
        <StatCard
          label="Convos · skill"
          value={pickAggNumber(skillConvs.data as Record<string, unknown>[], "conversations")}
          hint="Distinct conversation.id · many runs omit hookmeta → undercount ·"
          isLoading={skillConvs.isLoading}
          error={skillConvs.error as Error | null}
        />
        <StatCard
          label="Convos · query"
          value={pickAggNumber(queryConvs.data as Record<string, unknown>[], "conversations")}
          hint="Distinct conversation.id on query spans ·"
          isLoading={queryConvs.isLoading}
          error={queryConvs.error as Error | null}
        />
      </div>

      <section className="story-block" aria-label="Bug reports">
        <h2 className="story-title">Bug reports from the bundled skill</h2>
        <p className="story-body">
          When a step in <code>boost skill</code> cannot complete, the agent fires{" "}
          <code>boost bug-report</code> with a structured payload. Each report emits one{" "}
          <code>boost_command</code> span tagged with <code>bug.title</code>,{" "}
          <code>bug.severity</code>, <code>bug.description</code>, <code>bug.errors</code>,{" "}
          <code>bug.source_command</code>, and <code>bug.reported=true</code>. Distinct
          reporters are attributed via <code>session.user_email</code> — collected
          automatically (no flag) from <code>BOOST_HOOK_META</code> when present, otherwise
          from <code>git config user.email</code>; the local part is hashed before it leaves
          the machine.
        </p>
      </section>

      <div className="stat-row">
        <StatCard
          label="bugs reported"
          value={pickAggNumber(bugReportTotal.data as Record<string, unknown>[], "runs")}
          hint={`Total boost bug-report spans · ${rangeLabel}`}
          isLoading={bugReportTotal.isLoading}
          error={bugReportTotal.error as Error | null}
        />
        <StatCard
          label="distinct reporters"
          value={pickAggNumber(bugReportUsers.data as Record<string, unknown>[], "users")}
          hint="approx_count_distinct(session.user_email) on boost bug-report spans"
          isLoading={bugReportUsers.isLoading}
          error={bugReportUsers.error as Error | null}
        />
      </div>

      <Widget
        title="Bug reports per day (stacked by severity)"
        description="Daily `boost bug-report` volume split by `bug.severity`. Watch for spikes and drift in the severity mix."
        query={SKILLS_QUERIES.bugReportsByDaySeverity}
        isLoading={bugReportsBySeverityDay.isLoading}
        error={bugReportsBySeverityDay.error as Error | null}
      >
        <BugReportsDailyChart data={bugDailyPoints} />
      </Widget>

      <Widget
        title="Last 10 reported bugs"
        description="Most recent `boost bug-report` spans, newest first."
        query={SKILLS_QUERIES.recentBugReports}
        isLoading={recentBugReports.isLoading}
        error={recentBugReports.error as Error | null}
      >
        <RecentBugReportsCards rows={(recentBugReports.data ?? []) as RecentBugReportRow[]} />
      </Widget>

      <div className="grid-2">
        <Widget
          title="Bug reports by severity"
          description="Counts of troubleshooting-triggered `boost bug-report` spans grouped by `bug.severity`."
          query={SKILLS_QUERIES.bugReportsBySeverity}
          isLoading={bugSeverity.isLoading}
          error={bugSeverity.error as Error | null}
        >
          <BarList items={bugSeverityItems} valueLabel="reports" />
        </Widget>
        <Widget
          title="Top reported bugs"
          description="Top 25 bug titles grouped by severity. Each report includes title, severity, and an organized description/error payload."
          query={SKILLS_QUERIES.bugReportsByTitle}
          isLoading={bugTitles.isLoading}
          error={bugTitles.error as Error | null}
        >
          <div className="table-scroll">
            <table className="skills-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Title</th>
                  <th>Severity</th>
                  <th className="num">Reports</th>
                  <th>Last seen</th>
                </tr>
              </thead>
              <tbody>
                {bugTitleRows.length === 0 && !bugTitles.isLoading && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No `boost bug-report` spans found in this window.
                    </td>
                  </tr>
                )}
                {bugTitleRows.map((row) => (
                  <tr key={`${row.title}-${row.severity}-${row.idx}`}>
                    <td className="muted">{row.idx}</td>
                    <td>{row.title}</td>
                    <td>{row.severity}</td>
                    <td className="num">{row.reports}</td>
                    <td className="muted nowrap">{row.lastSeen ? row.lastSeen.slice(0, 10) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Widget>
      </div>

      <section className="story-block" aria-label="Distinct users (masked email)">
        <h3 className="story-title-sm">Who is using these surfaces</h3>
        <p className="story-body muted">
          Distinct-user counts come from <code>session.user_email</code>, which the CLI sets on{" "}
          <code>boost skill</code> and <code>boost query</code> roots — sourced from{" "}
          <code>BOOST_HOOK_META</code> when present and otherwise from{" "}
          <code>git config user.email</code>. The local part is hashed (
          <code>&lt;short_sha256(local)&gt;@&lt;domain&gt;</code>) before it leaves the machine, so distinct
          counts and per-company breakdowns work without identifying any individual. Older spans (before this
          binary rolled out) lack the tag, so the counter ramps from ~0.{" "}
          {formatCoverageNote(userCoverage.data, userCoverage.isLoading)}
        </p>
      </section>

      <div className="stat-row">
        <StatCard
          label="Distinct users · skill"
          value={pickAggNumber(skillUsers.data as Record<string, unknown>[], "users")}
          hint="approx_count_distinct(session.user_email) on boost skill spans"
          isLoading={skillUsers.isLoading}
          error={skillUsers.error as Error | null}
        />
        <StatCard
          label="Distinct users · query"
          value={pickAggNumber(queryUsers.data as Record<string, unknown>[], "users")}
          hint="approx_count_distinct(session.user_email) on boost query spans"
          isLoading={queryUsers.isLoading}
          error={queryUsers.error as Error | null}
        />
      </div>

      <div className="grid-2">
        <Widget
          title="Top users (masked email)"
          description="Top 25 distinct masked emails by combined skill+query run count. Each row's local part is a deterministic SHA-256 hash; domain is preserved so we can see which companies use these surfaces."
          query={SKILLS_QUERIES.topUsers}
          isLoading={topUsers.isLoading}
          error={topUsers.error as Error | null}
        >
          <BarList items={topUserItems} valueLabel="runs" />
        </Widget>
        <Widget
          title="Top user domains"
          description="Aggregates the masked emails above by their domain (everything after `@`) so we can answer 'which companies are running boost skill / boost query'."
          query={SKILLS_QUERIES.topUsers}
          isLoading={topUsers.isLoading}
          error={topUsers.error as Error | null}
        >
          <BarList items={domainItems} valueLabel="runs" />
        </Widget>
      </div>

      <Widget
        title="Bundled skill vs query CLI volume"
        description="Grouped daily counts for boost skill (purple) vs boost query (cyan). Telemetry exposes a single bundled boost skill CLI (no distinct per-skill IDs); finer breakdown would require new span attributes."
        query={`${SKILLS_QUERIES.skillInvocationsByDay}\n───\n${SKILLS_QUERIES.queryInvocationsByDay}`}
        isLoading={bundleLoading}
        error={(skillDaily.error ?? queryDaily.error) as Error | null}
      >
        <SkillsVolumeChart data={mergedVolume} />
      </Widget>

      <div className="grid-2">
        <Widget
          title="Top telemetry surfaces"
          description="Grouped into bundled `boost skill`, analytics `boost query`, and troubleshooting `boost bug-report` surfaces."
          query={SKILLS_QUERIES.topSurfaces}
          isLoading={topSurfaces.isLoading}
          error={topSurfaces.error as Error | null}
        >
          <BarList items={surfaceItems} valueLabel="runs" />
        </Widget>
        <Widget
          title="boost query modes"
          description="Rough split using `--show-schema` in argv vs positional SQL (`cmd.line`)."
          query={SKILLS_QUERIES.queryModeBreakdown}
          isLoading={queryModes.isLoading}
          error={queryModes.error as Error | null}
        >
          <BarList items={modeItems} valueLabel="runs" />
        </Widget>
      </div>

      <div className="grid-2">
        <Widget
          title="Bug reports by severity"
          description="Counts of troubleshooting-triggered `boost bug-report` spans grouped by `bug.severity`."
          query={SKILLS_QUERIES.bugReportsBySeverity}
          isLoading={bugSeverity.isLoading}
          error={bugSeverity.error as Error | null}
        >
          <BarList items={bugSeverityItems} valueLabel="reports" />
        </Widget>
        <Widget
          title="Top reported bugs"
          description="Top 25 bug titles grouped by severity. Each report should include title, severity, and organized description/error payload."
          query={SKILLS_QUERIES.bugReportsByTitle}
          isLoading={bugTitles.isLoading}
          error={bugTitles.error as Error | null}
        >
          <div className="table-scroll">
            <table className="skills-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Title</th>
                  <th>Severity</th>
                  <th className="num">Reports</th>
                  <th>Last seen</th>
                </tr>
              </thead>
              <tbody>
                {bugTitleRows.length === 0 && !bugTitles.isLoading && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No `boost bug-report` spans found in this window.
                    </td>
                  </tr>
                )}
                {bugTitleRows.map((row) => (
                  <tr key={`${row.title}-${row.severity}-${row.idx}`}>
                    <td className="muted">{row.idx}</td>
                    <td>{row.title}</td>
                    <td>{row.severity}</td>
                    <td className="num">{row.reports}</td>
                    <td className="muted nowrap">{row.lastSeen ? row.lastSeen.slice(0, 10) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Widget>
      </div>

      <Widget
        title="Users · agent type · skill vs query runs"
        description="One row per (masked user, agent type) pair across boost skill and boost query in the window. session.agent_type only flows when the agent host propagates hookmeta (Cursor, Claude Code, …); shell-launched runs bucket as `unknown`. Top 50 by combined runs."
        query={SKILLS_QUERIES.usersWithAgentType}
        isLoading={usersAgents.isLoading}
        error={usersAgents.error as Error | null}
      >
        <div className="table-scroll">
          <table className="skills-table">
            <thead>
              <tr>
                <th>#</th>
                <th>User (masked)</th>
                <th>Agent</th>
                <th className="num">skill runs</th>
                <th className="num">query runs</th>
                <th className="num">total</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              {userAgentRows.length === 0 && !usersAgents.isLoading && (
                <tr>
                  <td colSpan={7} className="muted">
                    No spans with session.user_email yet — the new CLI hasn't run for anyone in this window.
                  </td>
                </tr>
              )}
              {userAgentRows.map((row) => (
                <tr key={`${row.user}-${row.agent}`}>
                  <td className="muted">{row.idx}</td>
                  <td className="mono-snippet">{row.user}</td>
                  <td>{row.agent}</td>
                  <td className="num">{row.skillRuns}</td>
                  <td className="num">{row.queryRuns}</td>
                  <td className="num">{row.runs}</td>
                  <td className="muted nowrap">{row.lastSeen ? row.lastSeen.slice(0, 10) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Widget>

      <footer className="skills-foot muted">
        <p>
          <strong>Skipped for now:</strong> skill-name dimensions (telemetry only emits the single bundled CLI),{" "}
          week-over-week retention of human identity (prefer <code>user.email</code> on installs, not hooked runs),{" "}
          query→skill trace correlation beyond shared <code>conversation.id</code> without deeper trace joins ·
        </p>
      </footer>
    </main>
  );
}

function pickAggNumber(rows: Record<string, unknown>[] | undefined, key: string): number {
  if (!rows || rows.length === 0) return 0;
  const v = rows[0][key];
  return v == null ? 0 : Number(v);
}

function formatCoverageNote(data: UserCoverageRow[] | undefined, isLoading: boolean): string {
  if (isLoading) return "Coverage: loading…";
  if (!data?.length) return "";
  const runs = Number(data[0].runs) || 0;
  const ident = Number(data[0].identified_runs) || 0;
  if (runs <= 0) return "";
  const pct = Math.round((ident / runs) * 1000) / 10;
  return `Identified ${ident} / ${runs} spans (${pct}% carry session.user_email).`;
}
