import { useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGroundcoverQuery } from "./hooks/useGroundcover";
import type { AdoptionRange } from "./api/groundcover";
import { QUERIES } from "./api/queries";
import { Widget } from "./components/Widget";
import { StatCard } from "./components/StatCard";
import { BarList, type BarListItem } from "./components/BarList";
import { GrowthChart, type GrowthPoint } from "./components/GrowthChart";
import {
  ActivityChart,
  type ActivityPoint,
} from "./components/ActivityChart";
import { UsersList, type UserRow } from "./components/UsersList";
import { Story } from "./components/Story";
import {
  CompanyBreakdown,
  type CompanyRow,
} from "./components/CompanyBreakdown";
import {
  CompanyTrendChart,
  type CompanyTrendPoint,
} from "./components/CompanyTrendChart";
import { RepoAdoption, type RepoRow } from "./components/RepoAdoption";
import {
  CommandCoverage,
  type CommandsByRepoRow,
  type CompanyCoverageRow,
  type GlobalUnsupportedCommand,
  type UnsupportedByRepoRow,
  type UnsupportedCommand,
} from "./components/CommandCoverage";
import { SkillsPage } from "./pages/SkillsPage";
import { toBucketISODate } from "./utils/time";
import { CX_QUERIES } from "./api/cxQueries";
import { useCoralogixQuery } from "./hooks/useCoralogix";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
    },
  },
});

const RANGES: { value: AdoptionRange; label: string }[] = [
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
];

const RANGE_LABEL: Record<AdoptionRange, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
};

type Page = "adoption" | "skills";

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <DashboardApp />
    </QueryClientProvider>
  );
}

function DashboardApp() {
  const [range, setRange] = useState<AdoptionRange>("30d");
  const [page, setPage] = useState<Page>(() => pageFromHash());
  // Coralogix is opt-in (see vite.config.ts comment). The long tail of
  // pre-migration Boost binaries still ships there, so the toggle lets
  // the user pull that data on demand without burning Coralogix quota
  // on every page load.
  const [cxEnabled, setCxEnabled] = useState(false);

  useEffect(() => {
    const onHashChange = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return (
    <div className="shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <img className="brand-icon" src="/boost_icon.svg" alt="" />
          </div>
          <div>
            <h1>Boost Adoption</h1>
            <div className="sub">Measuring our success</div>
          </div>
        </div>

        <div className="header-actions">
          <nav className="page-nav" aria-label="Dashboard pages">
            <a
              className={`page-nav-link ${page === "adoption" ? "active" : ""}`}
              href="#/adoption"
            >
              Adoption
            </a>
            <a
              className={`page-nav-link ${page === "skills" ? "active" : ""}`}
              href="#/skills"
            >
              Skills
            </a>
          </nav>

          {page === "adoption" && (
            <button
              type="button"
              className={`cx-toggle ${cxEnabled ? "active" : ""}`}
              onClick={() => setCxEnabled((v) => !v)}
              aria-pressed={cxEnabled}
              title={
                cxEnabled
                  ? "Stop merging Coralogix long-tail data"
                  : "Pull pre-migration data from Coralogix and merge into the company / repo widgets"
              }
            >
              <span className="cx-toggle-dot" aria-hidden />
              {cxEnabled ? "Coralogix on" : "Load Coralogix"}
            </button>
          )}

          <div className="range-picker" role="tablist" aria-label="Time range">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                role="tab"
                aria-selected={range === r.value}
                className={`range-btn ${range === r.value ? "active" : ""}`}
                onClick={() => setRange(r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {page === "skills" ? (
        <SkillsPage range={range} rangeLabel={RANGE_LABEL[range]} />
      ) : (
        <AdoptionPage range={range} cxEnabled={cxEnabled} />
      )}
    </div>
  );
}

function AdoptionPage({
  range,
  cxEnabled,
}: {
  range: AdoptionRange;
  cxEnabled: boolean;
}) {
  return (
    <main>
      <Story range={range} rangeLabel={RANGE_LABEL[range]} />

      <StatRow range={range} />

      <CompanyBreakdownWidget range={range} cxEnabled={cxEnabled} />
      <CommandCoverageWidget range={range} cxEnabled={cxEnabled} />
      <RepoAdoptionWidget range={range} cxEnabled={cxEnabled} />
      <CompanyTrendWidget range={range} />

      <GrowthWidget range={range} />
      <ActivityWidget range={range} />

      <div className="grid-2">
        <TopCommandsWidget range={range} />
        <VersionsWidget range={range} />
      </div>

      <div className="grid-2">
        <OsWidget range={range} />
      <AgentTypesWidget range={range} />
      </div>
    </main>
  );
}

function pageFromHash(): Page {
  const hash = window.location.hash.toLowerCase();
  if (hash === "#/skills" || hash === "#skills") return "skills";
  return "adoption";
}

// ── Headline stat row ─────────────────────────────────────────────────

interface SingleNumberRow {
  users?: number | null;
  conversations?: number | null;
  commands?: number | null;
}

function StatRow({ range }: { range: AdoptionRange }) {
  const [usersExpanded, setUsersExpanded] = useState(false);

  const users = useGroundcoverQuery<SingleNumberRow>(
    "totalUsers",
    QUERIES.totalUsers,
    range,
  );
  const convos = useGroundcoverQuery<SingleNumberRow>(
    "totalConversations",
    QUERIES.totalConversations,
    range,
  );
  const commands = useGroundcoverQuery<SingleNumberRow>(
    "totalCommands",
    QUERIES.totalCommands,
    range,
  );

  return (
    <>
      <div className="stat-row">
        <StatCard
          label="Unique Users"
          value={pickNumber(users.data, "users")}
          hint={`Click to see all users · ${RANGE_LABEL[range]}`}
          isLoading={users.isLoading}
          error={users.error as Error | null}
          onClick={() => setUsersExpanded((v) => !v)}
          expanded={usersExpanded}
        />
        <StatCard
          label="Conversations"
          value={pickNumber(convos.data, "conversations")}
          hint={`Distinct conversation.id seen · ${RANGE_LABEL[range]}`}
          isLoading={convos.isLoading}
          error={convos.error as Error | null}
        />
        <StatCard
          label="Commands Wrapped"
          value={pickNumber(commands.data, "commands")}
          hint={`Total command spans · ${RANGE_LABEL[range]}`}
          isLoading={commands.isLoading}
          error={commands.error as Error | null}
        />
      </div>

      {usersExpanded && <UsersListPanel range={range} />}
    </>
  );
}

// ── Users drill-down (rendered when the Unique Users card is open) ──

interface UsersListRow {
  email: string;
  source?: string | null;
  latest_version?: string | null;
  acceptances: number;
  first_seen: string | number;
  last_seen: string | number;
}

function UsersListPanel({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<UsersListRow>(
    "usersList",
    QUERIES.usersList,
    range,
  );

  const rows = useMemo<UserRow[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.email)
      // Belt-and-suspenders: the gcQL query already drops the synthetic
      // demo identities, but we also strip them here so a stale React
      // Query cache can't leak them back into the table.
      .filter((r) => !r.email.toLowerCase().startsWith("gc-demo-dev-"))
      .map((r) => ({
        email: r.email,
        source: r.source ?? "",
        latestVersion: r.latest_version ?? "",
        acceptances: Number(r.acceptances) || 0,
        firstSeen: toBucketISODate(r.first_seen),
        lastSeen: toBucketISODate(r.last_seen),
      }));
  }, [data]);

  return (
    <UsersList
      rows={rows}
      isLoading={isLoading}
      error={error as Error | null}
      query={QUERIES.usersList}
    />
  );
}

function pickNumber(
  rows: SingleNumberRow[] | undefined,
  key: keyof SingleNumberRow,
): number | null {
  if (!rows || rows.length === 0) return 0;
  const v = rows[0][key];
  return v == null ? 0 : Number(v);
}

// ── New users (growth) ────────────────────────────────────────────────

interface NewUserRow {
  // gcQL surfaces `stats by (_time:1d)` buckets as ISO 8601 strings
  // (e.g. "2026-05-13T00:00:00Z"); during the migration we still
  // accept the historical nanos-since-epoch shape for resilience.
  day: string | number;
  new_users: number;
}

function GrowthWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<NewUserRow>(
    "growth",
    QUERIES.newUsersPerDay,
    range,
  );

  const points = useMemo<GrowthPoint[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.day != null)
      .map((r) => ({
        day: toBucketISODate(r.day),
        newUsers: Number(r.new_users) || 0,
      }));
  }, [data]);

  return (
    <Widget
      title="New Users per Day"
      description="Users whose first terms_acceptance fell on each day in the window — i.e. fresh installs we acquired that day."
      query={QUERIES.newUsersPerDay}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <GrowthChart data={points} />
    </Widget>
  );
}

// ── Per-day activity (commands + conversations) ───────────────────────

interface ActivityRow {
  day: string | number;
  commands: number;
  conversations: number;
}

function ActivityWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<ActivityRow>(
    "activity",
    QUERIES.activityPerDay,
    range,
  );

  const points = useMemo<ActivityPoint[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.day != null)
      .map((r) => ({
        day: toBucketISODate(r.day),
        commands: Number(r.commands) || 0,
        conversations: Number(r.conversations) || 0,
      }));
  }, [data]);

  return (
    <Widget
      title="Daily Activity"
      description="Wrapped commands and distinct agent conversations per day. Conversations shown on a secondary axis since the volumes differ by ~10×."
      query={QUERIES.activityPerDay}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <ActivityChart data={points} />
    </Widget>
  );
}

// ── Top commands ──────────────────────────────────────────────────────

interface CommandRow {
  cmd: string;
  runs: number;
}

function TopCommandsWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<CommandRow>(
    "topCommands",
    QUERIES.topCommands,
    range,
  );

  const items = useMemo<BarListItem[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.cmd)
      .map((r) => ({ label: r.cmd, value: Number(r.runs) || 0 }));
  }, [data]);

  return (
    <Widget
      title="Top Wrapped Commands"
      description="Most-invoked underlying tools (cmd.name on command spans). Tells us which integrations earn their keep."
      query={QUERIES.topCommands}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <BarList items={items} valueLabel="runs" />
    </Widget>
  );
}

// ── Boost version distribution ────────────────────────────────────────

interface VersionRow {
  version: string;
  users: number;
}

function VersionsWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<VersionRow>(
    "versions",
    QUERIES.versionDistribution,
    range,
  );

  const items = useMemo<BarListItem[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.version)
      .map((r) => ({ label: r.version, value: Number(r.users) || 0 }));
  }, [data]);

  return (
    <Widget
      title="Boost Versions"
      description="Distinct users on each boost.version recorded at terms acceptance. Reveals how fast updates roll out across the install base."
      query={QUERIES.versionDistribution}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <BarList items={items} valueLabel="users" />
    </Widget>
  );
}

// ── OS distribution ───────────────────────────────────────────────────

interface OsRow {
  os: string;
  users: number;
}

function OsWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<OsRow>(
    "os",
    QUERIES.osDistribution,
    range,
  );

  const items = useMemo<BarListItem[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.os)
      .map((r) => ({ label: r.os, value: Number(r.users) || 0 }));
  }, [data]);

  return (
    <Widget
      title="Operating Systems"
      description="Distinct users per os.type. Confirms the platform mix we need to keep healthy in CI."
      query={QUERIES.osDistribution}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <BarList items={items} valueLabel="users" />
    </Widget>
  );
}

// ── Adoption by company (CI vs Agents, per email domain) ─────────────

interface CompanyCommandRow {
  user_email: string;
  total_spans: number;
  native_commands: number;
  wrapped_commands: number;
  delegated_commands: number;
  ci_commands: number;
  agent_commands: number;
  before_bytes?: number | null;
  after_bytes?: number | null;
  conversations: number;
  last_seen: string | number | null;
}

interface DelegatedCommandRow {
  user_email: string;
  cmd: string;
  runs: number;
  last_seen: string | number | null;
}

interface UnsupportedCommandRow {
  cmd: string;
  runs: number;
  repos?: number | null;
  users?: number | null;
  last_seen: string | number | null;
}

interface UnsupportedByRepoQueryRow {
  cmd: string;
  repo: string;
  runs: number;
  last_seen: string | number | null;
}

// Per-(repo, span.type, cmd, span.name) row from `commandsByRepoBreakdown`.
// Covers ALL command activity (wrapped + delegated + boost_command +
// report_command), not just delegated. The Coverage widget uses this
// to attribute spans to a company via repo owner even when
// session.user_email is absent — see the motivating @litt.security
// example in queries.ts.
interface CommandsByRepoBreakdownQueryRow {
  repo: string;
  type: string;
  cmd: string | null;
  op: string | null;
  runs: number;
  last_seen: string | number | null;
}

interface CompanyEmailRow {
  email: string;
}

function CompanyBreakdownWidget({
  range,
  cxEnabled,
}: {
  range: AdoptionRange;
  cxEnabled: boolean;
}) {
  // Pull three feeds and merge them client-side:
  //
  //   1. installsAllTime — companyEmails at the widest range we can
  //      ask Groundcover for, so a company that installed Boost
  //      months ago (pre-Coralogix→Groundcover migration the data may
  //      pre-date our retention, but anything inside retention shows up)
  //      still appears in the dropdown even if they haven't installed
  //      anything new in the user's selected window.
  //   2. sessionsAllTime — commandsByDomain at the same wide range, so
  //      domains that only ever surfaced via session.user_email (no
  //      terms_acceptance in retention) still surface as known
  //      companies. This is the "still using Boost despite a stale
  //      install record" case the user flagged.
  //   3. cmds — commandsByDomain at the user-selected window. Drives
  //      every per-window counter (Native / Wrapped / CI / Agent).
  //
  // The dropdown lists the union of (1)+(2); the table shows (3)'s
  // counters with 0 where applicable. Companies that exist in the
  // discovery feeds but have no recent activity stay visible — which
  // is exactly what the customer-facing view needs.
  const installsAllTime = useGroundcoverQuery<CompanyEmailRow>(
    "companyEmailsAll",
    QUERIES.companyEmails,
    "all",
  );
  const sessionsAllTime = useGroundcoverQuery<CompanyCommandRow>(
    "commandsByDomainAll",
    QUERIES.commandsByDomain,
    "all",
  );
  const cmds = useGroundcoverQuery<CompanyCommandRow>(
    "commandsByDomain",
    QUERIES.commandsByDomain,
    range,
  );
  // Third discovery feed: repo activity. Some customers (e.g.
  // litt-security/monolitt) never ran `boost init` and their spans
  // never carry session.user_email, so the only way the company
  // appears in this widget is via the vcs.repository.name owner
  // segment. Reuses the same react-query cache key as the repo widget
  // ("repoAdoptionAll" at the "all" range) so there's no extra fetch.
  const reposAllTime = useGroundcoverQuery<RepoQueryRow>(
    "repoAdoptionAll",
    QUERIES.repoAdoption,
    "all",
  );

  // Coralogix mirrors of the same three feeds. Disabled by default;
  // the user flips them on with the header toggle. We keep the wide
  // (all-time) discovery feeds at "all" too so a long-tail company
  // shows up regardless of which window the user is staring at.
  const cxInstallsAllTime = useCoralogixQuery<CompanyEmailRow>(
    "companyEmailsAll",
    CX_QUERIES.companyEmails,
    "all",
    { enabled: cxEnabled },
  );
  const cxSessionsAllTime = useCoralogixQuery<CompanyCommandRow>(
    "commandsByDomainAll",
    CX_QUERIES.commandsByDomain,
    "all",
    { enabled: cxEnabled },
  );
  const cxCmds = useCoralogixQuery<CompanyCommandRow>(
    "commandsByDomain",
    CX_QUERIES.commandsByDomain,
    range,
    { enabled: cxEnabled },
  );
  const cxReposAllTime = useCoralogixQuery<RepoQueryRow>(
    "repoAdoptionAll",
    CX_QUERIES.repoAdoption,
    "all",
    { enabled: cxEnabled },
  );

  // SHA-256 of each install email's local part, batched into a
  // Map<domain, Set<maskedEmail>> so the sync merge below can match
  // installs to active session emails (MaskEmail does the same hash
  // in the CLI — see internal/tracing/user_email.go). Computed once
  // per install-feed change.
  const [maskedInstallsByDomain, setMaskedInstallsByDomain] = useState<
    Map<string, Set<string>>
  >(new Map());
  useEffect(() => {
    let cancelled = false;
    const seen = new Set<string>();
    const candidates: string[] = [];
    for (const r of installsAllTime.data ?? []) candidates.push(r.email ?? "");
    if (cxEnabled)
      for (const r of cxInstallsAllTime.data ?? [])
        candidates.push(r.email ?? "");
    (async () => {
      const out = new Map<string, Set<string>>();
      for (const raw of candidates) {
        const email = raw.toLowerCase().trim();
        if (!email || email.startsWith("gc-demo-dev-")) continue;
        if (seen.has(email)) continue;
        seen.add(email);
        const at = email.lastIndexOf("@");
        if (at <= 0 || at === email.length - 1) continue;
        const domain = email.slice(at + 1);
        const local = email.slice(0, at);
        const masked = `${await sha256Hex12(local)}@${domain}`;
        let s = out.get(domain);
        if (!s) {
          s = new Set();
          out.set(domain, s);
        }
        s.add(masked);
      }
      if (!cancelled) setMaskedInstallsByDomain(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [installsAllTime.data, cxEnabled, cxInstallsAllTime.data]);

  const rows = useMemo<CompanyRow[]>(() => {
    const byDomain = new Map<string, CompanyRow>();
    // Deduped sets per domain. Without these, an install email that
    // shows up in both Groundcover (post-migration) and Coralogix
    // (pre-migration) would be counted twice — that was making the
    // install count look too high and the install/active ratio look
    // too low. Same dedup for the active session.user_email values
    // so we never inflate the active number across backends.
    const installSet = new Map<string, Set<string>>();
    const activeSet = new Map<string, Set<string>>();
    const ensure = (domain: string): CompanyRow => {
      let row = byDomain.get(domain);
      if (!row) {
        row = {
          domain,
          // Default to "real" @domain; the repo-owner pass below sets
          // this to true for any owner-derived row that doesn't have
          // a matching email install/session.
          isOwnerOnly: !domain.includes("."),
          installs: 0,
          activeUsers: 0,
          matchedUsers: 0,
          repos: 0,
          repoSpans: 0,
          nativeCommands: 0,
          ciCommands: 0,
          agentCommands: 0,
          wrappedCommands: 0,
          conversations: 0,
        };
        byDomain.set(domain, row);
      }
      return row;
    };
    const domainOf = (raw: string | undefined | null): string | null => {
      const email = (raw ?? "").toLowerCase().trim();
      if (!email || email.startsWith("gc-demo-dev-")) return null;
      const at = email.lastIndexOf("@");
      if (at <= 0 || at === email.length - 1) return null;
      return email.slice(at + 1);
    };
    const addInstall = (email: string | undefined | null) => {
      const e = (email ?? "").toLowerCase().trim();
      const domain = domainOf(e);
      if (!domain) return;
      let s = installSet.get(domain);
      if (!s) {
        s = new Set();
        installSet.set(domain, s);
      }
      s.add(e);
      ensure(domain);
    };
    const addActive = (email: string | undefined | null) => {
      const e = (email ?? "").toLowerCase().trim();
      const domain = domainOf(e);
      if (!domain) return;
      let s = activeSet.get(domain);
      if (!s) {
        s = new Set();
        activeSet.set(domain, s);
      }
      s.add(e);
      ensure(domain);
    };

    // (1) installs across the widest range. Counts distinct people
    // (set semantics), so a user with terms_acceptance in both
    // backends is one install, not two.
    for (const r of installsAllTime.data ?? []) addInstall(r.email);
    // (2) register domains that show up only via session.user_email.
    for (const r of sessionsAllTime.data ?? []) {
      const domain = domainOf(r.user_email);
      if (domain) ensure(domain);
    }
    if (cxEnabled) {
      for (const r of cxInstallsAllTime.data ?? []) addInstall(r.email);
      for (const r of cxSessionsAllTime.data ?? []) {
        const domain = domainOf(r.user_email);
        if (domain) ensure(domain);
      }
    }

    // (3) per-window activity. activeUsers comes from the deduped
    // session.user_email set so the same user appearing in both
    // backends is one active user, not two.
    for (const r of cmds.data ?? []) {
      const domain = domainOf(r.user_email);
      if (!domain) continue;
      const row = ensure(domain);
      addActive(r.user_email);
      row.nativeCommands += Number(r.native_commands) || 0;
      row.wrappedCommands += Number(r.wrapped_commands) || 0;
      row.ciCommands += Number(r.ci_commands) || 0;
      row.agentCommands += Number(r.agent_commands) || 0;
      row.conversations += Number(r.conversations) || 0;
    }
    if (cxEnabled) {
      for (const r of cxCmds.data ?? []) {
        const domain = domainOf(r.user_email);
        if (!domain) continue;
        const row = ensure(domain);
        addActive(r.user_email);
        row.nativeCommands += Number(r.native_commands) || 0;
        row.wrappedCommands += Number(r.wrapped_commands) || 0;
        row.ciCommands += Number(r.ci_commands) || 0;
        row.agentCommands += Number(r.agent_commands) || 0;
        row.conversations += Number(r.conversations) || 0;
      }
    }

    // (4) Repo attribution — surfaces companies that have ZERO
    // installs and ZERO session.user_email but DO emit boost spans
    // inside a versioned repo (litt-security/monolitt is the
    // canonical example). For each repo we heuristically map the
    // owner segment to a @domain so jfrog/JFROG/jfrog-fastci all
    // roll up under @jfrog.com and litt-security under @litt.security.
    // Owners we can't match anywhere become bare repo-owner rows
    // (e.g. `vigneshs/`) — they still surface in the table so
    // nothing is hidden.
    const knownDomains = new Set<string>(byDomain.keys());
    const repoSetByDomain = new Map<string, Set<string>>();
    const ingestRepos = (data: RepoQueryRow[] | undefined) => {
      if (!data) return;
      for (const r of data) {
        const norm = normalizeRepo(r.repo);
        if (!norm) continue;
        const domain = inferDomain(norm.owner, knownDomains);
        const row = ensure(domain);
        let s = repoSetByDomain.get(domain);
        if (!s) {
          s = new Set();
          repoSetByDomain.set(domain, s);
        }
        s.add(norm.repo);
        row.repoSpans += Number(r.spans) || 0;
      }
    };
    ingestRepos(reposAllTime.data);
    if (cxEnabled) ingestRepos(cxReposAllTime.data);

    // Finalize — populate distinct counts and matched intersection.
    for (const row of byDomain.values()) {
      row.installs = installSet.get(row.domain)?.size ?? 0;
      const active = activeSet.get(row.domain) ?? new Set<string>();
      row.activeUsers = active.size;
      // Match = install emails (hashed via SHA-256 first-12-hex,
      // same as CLI MaskEmail) that also appear in the active set.
      // This is the only ratio you can honestly divide — comparing
      // raw `active / installs` mixes two attribution paths
      // (git-config-email vs hookmeta-email) that often differ.
      const masked = maskedInstallsByDomain.get(row.domain);
      if (masked && active.size) {
        let n = 0;
        for (const m of masked) if (active.has(m)) n += 1;
        row.matchedUsers = n;
      } else {
        row.matchedUsers = 0;
      }
      row.repos = repoSetByDomain.get(row.domain)?.size ?? 0;
      // A row should display as owner-only ONLY when its domain has
      // no email-attribution at all. If an email install ever
      // surfaced for the same key, treat as a real @domain.
      if (row.installs > 0 || row.activeUsers > 0) row.isOwnerOnly = false;
    }

    return Array.from(byDomain.values());
  }, [
    installsAllTime.data,
    sessionsAllTime.data,
    cmds.data,
    reposAllTime.data,
    cxEnabled,
    cxInstallsAllTime.data,
    cxSessionsAllTime.data,
    cxCmds.data,
    cxReposAllTime.data,
    maskedInstallsByDomain,
  ]);

  return (
    <Widget
      title={`Adoption by Company${cxEnabled ? " · +Coralogix" : ""}`}
      description={
        cxEnabled
          ? "Groundcover + Coralogix UNION. Installs are deduped across both backends; the Coralogix path auto-promotes to the archive tier for windows wider than 192h, so historical installs from before the Coralogix→Groundcover migration come through. `Matched` = install emails whose MaskEmail hash also appears in the active session.user_email set — the only ratio that's safe to divide, because raw install vs raw active compares git-config emails against Cursor hookmeta emails which often differ."
          : "Companies (email @domain) ever known to Boost — installs from terms_acceptance + every masked session.user_email seen on any span. `Matched` = install emails whose MaskEmail hash also appears in the active session set; raw install vs raw active mixes two attribution paths (git config vs hookmeta) and looks artificially low. Flip the header toggle to merge in Coralogix's pre-migration history."
      }
      query={
        cxEnabled
          ? `# Groundcover installs (all-time)\n${QUERIES.companyEmails}\n\n# Groundcover sessions (all-time) + activity (window)\n${QUERIES.commandsByDomain}\n\n# Coralogix installs (all-time)\n${CX_QUERIES.companyEmails}\n\n# Coralogix sessions (all-time) + activity (window)\n${CX_QUERIES.commandsByDomain}`
          : `# installs (all-time)\n${QUERIES.companyEmails}\n\n# sessions (all-time) + activity (window)\n${QUERIES.commandsByDomain}`
      }
      isLoading={
        installsAllTime.isLoading ||
        sessionsAllTime.isLoading ||
        cmds.isLoading ||
        (cxEnabled &&
          (cxInstallsAllTime.isLoading ||
            cxSessionsAllTime.isLoading ||
            cxCmds.isLoading))
      }
      error={
        (installsAllTime.error as Error | null) ??
        (sessionsAllTime.error as Error | null) ??
        (cmds.error as Error | null) ??
        (cxEnabled
          ? ((cxInstallsAllTime.error as Error | null) ??
            (cxSessionsAllTime.error as Error | null) ??
            (cxCmds.error as Error | null))
          : null)
      }
    >
      <CompanyBreakdown rows={rows} />
    </Widget>
  );
}

// ── Command coverage by company (supported vs delegated) ─────────────

function CommandCoverageWidget({
  range,
  cxEnabled,
}: {
  range: AdoptionRange;
  cxEnabled: boolean;
}) {
  // Reuse the same cache key `commandsByDomain` the company widget
  // already populates, so this widget rides for free on that fetch.
  // commandsByDomain gives us aggregate counts + token-saving bytes
  // per masked user; delegatedCommandsByDomain gives us the per-cmd
  // breakdown that drives the "what should we add support for"
  // focus card.
  const cmds = useGroundcoverQuery<CompanyCommandRow>(
    "commandsByDomain",
    QUERIES.commandsByDomain,
    range,
  );
  const delegated = useGroundcoverQuery<DelegatedCommandRow>(
    "delegatedCommandsByDomain",
    QUERIES.delegatedCommandsByDomain,
    range,
  );
  // The global feeds are the heavy lifters: most delegated spans in
  // production today lack session.user_email, so unsupportedCommands
  // / unsupportedByRepo are what surface the actual support backlog
  // even when per-email attribution is empty.
  const unsupp = useGroundcoverQuery<UnsupportedCommandRow>(
    "unsupportedCommands",
    QUERIES.unsupportedCommands,
    range,
  );
  const unsuppRepo = useGroundcoverQuery<UnsupportedByRepoQueryRow>(
    "unsupportedByRepo",
    QUERIES.unsupportedByRepo,
    range,
  );
  // ALL command activity per repo (not just delegated). Powers the
  // company focus card's "All command activity in repos owned by
  // ‘x’" panel, which is what surfaces native / wrapped runs from
  // customers whose spans don't carry session.user_email (the
  // canonical case is the @litt.security `boost report` runs).
  const cmdsByRepo = useGroundcoverQuery<CommandsByRepoBreakdownQueryRow>(
    "commandsByRepoBreakdown",
    QUERIES.commandsByRepoBreakdown,
    range,
  );
  const cxCmds = useCoralogixQuery<CompanyCommandRow>(
    "commandsByDomain",
    CX_QUERIES.commandsByDomain,
    range,
    { enabled: cxEnabled },
  );
  const cxDelegated = useCoralogixQuery<DelegatedCommandRow>(
    "delegatedCommandsByDomain",
    CX_QUERIES.delegatedCommandsByDomain,
    range,
    { enabled: cxEnabled },
  );
  const cxUnsupp = useCoralogixQuery<UnsupportedCommandRow>(
    "unsupportedCommands",
    CX_QUERIES.unsupportedCommands,
    range,
    { enabled: cxEnabled },
  );
  const cxUnsuppRepo = useCoralogixQuery<UnsupportedByRepoQueryRow>(
    "unsupportedByRepo",
    CX_QUERIES.unsupportedByRepo,
    range,
    { enabled: cxEnabled },
  );
  const cxCmdsByRepo = useCoralogixQuery<CommandsByRepoBreakdownQueryRow>(
    "commandsByRepoBreakdown",
    CX_QUERIES.commandsByRepoBreakdown,
    range,
    { enabled: cxEnabled },
  );

  const { rows, global, byRepo, byRepoAll } = useMemo(() => {
    const byDomain = new Map<string, CompanyCoverageRow>();
    const byDomainCmd = new Map<string, Map<string, UnsupportedCommand>>();
    const globalCmd = new Map<
      string,
      { runs: number; companies: Set<string>; lastSeen: string }
    >();

    const ensureDomain = (domain: string): CompanyCoverageRow => {
      let row = byDomain.get(domain);
      if (!row) {
        row = {
          domain,
          wrappedCommands: 0,
          delegatedCommands: 0,
          totalCommands: 0,
          coveragePct: null,
          savingPct: null,
          beforeBytes: 0,
          afterBytes: 0,
          unsupportedCommands: [],
        };
        byDomain.set(domain, row);
      }
      return row;
    };

    const ingestCommands = (data: CompanyCommandRow[] | undefined) => {
      if (!data) return;
      for (const r of data) {
        const domain = domainOf(r.user_email);
        if (!domain) continue;
        const row = ensureDomain(domain);
        row.wrappedCommands += Number(r.wrapped_commands) || 0;
        row.delegatedCommands += Number(r.delegated_commands) || 0;
        row.beforeBytes += Number(r.before_bytes) || 0;
        row.afterBytes += Number(r.after_bytes) || 0;
      }
    };

    const ingestDelegated = (data: DelegatedCommandRow[] | undefined) => {
      if (!data) return;
      for (const r of data) {
        const domain = domainOf(r.user_email);
        if (!domain) continue;
        const cmd = (r.cmd ?? "").trim();
        if (!cmd) continue;
        const runs = Number(r.runs) || 0;
        const lastSeen = toBucketISODate(r.last_seen ?? "");

        // Per-(domain, cmd) drill-down used by the company focus card.
        let perDomain = byDomainCmd.get(domain);
        if (!perDomain) {
          perDomain = new Map();
          byDomainCmd.set(domain, perDomain);
        }
        const prev = perDomain.get(cmd);
        if (prev) {
          prev.runs += runs;
          if (lastSeen > prev.lastSeen) prev.lastSeen = lastSeen;
        } else {
          perDomain.set(cmd, { cmd, runs, lastSeen });
        }

        // Global "what should we add support for" rollup.
        const g = globalCmd.get(cmd);
        if (g) {
          g.runs += runs;
          g.companies.add(domain);
          if (lastSeen > g.lastSeen) g.lastSeen = lastSeen;
        } else {
          globalCmd.set(cmd, {
            runs,
            companies: new Set([domain]),
            lastSeen,
          });
        }
      }
    };

    ingestCommands(cmds.data);
    ingestDelegated(delegated.data);
    if (cxEnabled) {
      ingestCommands(cxCmds.data);
      ingestDelegated(cxDelegated.data);
    }

    // Finalize: compute derived fields and attach the per-domain
    // unsupported list (sorted by runs desc) for the table chips
    // and the focus card.
    for (const row of byDomain.values()) {
      row.totalCommands = row.wrappedCommands + row.delegatedCommands;
      row.coveragePct =
        row.totalCommands === 0 ? null : row.wrappedCommands / row.totalCommands;
      row.savingPct =
        row.beforeBytes <= 0
          ? null
          : Math.max(0, (row.beforeBytes - row.afterBytes) / row.beforeBytes);
      const perDomain = byDomainCmd.get(row.domain);
      if (perDomain) {
        row.unsupportedCommands = Array.from(perDomain.values()).sort(
          (a, b) => b.runs - a.runs,
        );
      }
    }

    // Email-attributed view (often sparse — the per-email feed
    // captures only those delegated spans that happen to carry
    // session.user_email). We keep it but it's the secondary signal.
    const emailGlobal = Array.from(globalCmd.entries()).map(([cmd, v]) => ({
      cmd,
      display: basename(cmd),
      runs: v.runs,
      repos: 0,
      companies: v.companies.size,
      lastSeen: v.lastSeen,
    }));

    // Global ranking from the no-filter unsupportedCommands feed.
    // This is the actionable list — every delegated invocation that
    // lacks session.user_email still lands here. We sum GC + CX
    // rows per cmd so the same `make` from the new and the
    // pre-migration binary aggregate cleanly.
    const globalMap = new Map<string, GlobalUnsupportedCommand>();
    const ingestGlobalUnsupp = (data: UnsupportedCommandRow[] | undefined) => {
      if (!data) return;
      for (const r of data) {
        const cmd = (r.cmd ?? "").trim();
        if (!cmd) continue;
        const lastSeen = toBucketISODate(r.last_seen ?? "");
        const prev = globalMap.get(cmd);
        if (prev) {
          prev.runs += Number(r.runs) || 0;
          prev.repos += Number(r.repos) || 0;
          if (lastSeen > prev.lastSeen) prev.lastSeen = lastSeen;
        } else {
          globalMap.set(cmd, {
            cmd,
            display: basename(cmd),
            runs: Number(r.runs) || 0,
            repos: Number(r.repos) || 0,
            // No per-cmd company count from this feed; fold in the
            // email-attributed signal below for any cmd that hit it.
            companies: 0,
            lastSeen,
          });
        }
      }
    };
    ingestGlobalUnsupp(unsupp.data);
    if (cxEnabled) ingestGlobalUnsupp(cxUnsupp.data);
    // Fold email-attributed company counts back in so the chips on a
    // cmd that DID have email attribution carry the better signal.
    for (const eg of emailGlobal) {
      const m = globalMap.get(eg.cmd);
      if (m) {
        m.companies = Math.max(m.companies, eg.companies);
      } else {
        globalMap.set(eg.cmd, {
          cmd: eg.cmd,
          display: eg.display,
          runs: eg.runs,
          repos: 0,
          companies: eg.companies,
          lastSeen: eg.lastSeen,
        });
      }
    }
    const global: GlobalUnsupportedCommand[] = Array.from(globalMap.values())
      .sort((a, b) => b.runs - a.runs || b.repos - a.repos);

    // Per-(cmd, repo) feed for both per-cmd drill-downs and per-
    // company heuristic matching. Normalize repo to extract `owner`
    // — `JFROG/xray` → owner `jfrog`, lowercased so a domain like
    // `jfrog.com` can probe with `domain.split('.')[0].toLowerCase()`.
    const byRepoMap = new Map<string, UnsupportedByRepoRow>();
    const ingestByRepo = (data: UnsupportedByRepoQueryRow[] | undefined) => {
      if (!data) return;
      for (const r of data) {
        const cmd = (r.cmd ?? "").trim();
        const repo = (r.repo ?? "").trim();
        if (!cmd || !repo) continue;
        // Strip a leading "//host/" (Bitbucket / internal git URL
        // leakage) so the owner segment is sane.
        const cleaned = repo.replace(/^\/\/[^/]+\//, "");
        const ownerSeg = cleaned.split("/").filter(Boolean)[0] ?? "";
        const owner = ownerSeg.toLowerCase();
        const key = `${cmd}::${cleaned}`;
        const lastSeen = toBucketISODate(r.last_seen ?? "");
        const prev = byRepoMap.get(key);
        if (prev) {
          prev.runs += Number(r.runs) || 0;
          if (lastSeen > prev.lastSeen) prev.lastSeen = lastSeen;
        } else {
          byRepoMap.set(key, {
            cmd,
            display: basename(cmd),
            repo: cleaned,
            owner,
            runs: Number(r.runs) || 0,
            lastSeen,
          });
        }
      }
    };
    ingestByRepo(unsuppRepo.data);
    if (cxEnabled) ingestByRepo(cxUnsuppRepo.data);
    const byRepo = Array.from(byRepoMap.values()).sort(
      (a, b) => b.runs - a.runs,
    );

    // Same shape as `byRepo` but covers ALL command activity (wrapped
    // + delegated + boost_command + report_command). The dedup key
    // includes span.type because the same repo can run the same cmd
    // in multiple modes (e.g. `pnpm` wrapped vs delegated), and we
    // want each row to render as its own chip under its own type
    // group. The display label prefers cmd.name when present and
    // falls back to span.name (e.g. "boost report" for native
    // boost_command spans where cmd.name is empty).
    const byRepoAllMap = new Map<string, CommandsByRepoRow>();
    const ingestByRepoAll = (
      data: CommandsByRepoBreakdownQueryRow[] | undefined,
    ) => {
      if (!data) return;
      for (const r of data) {
        const repo = (r.repo ?? "").trim();
        const type = (r.type ?? "").trim();
        if (!repo || !type) continue;
        const rawCmd = (r.cmd ?? "").trim();
        const op = (r.op ?? "").trim();
        // Prefer cmd.name (the actual tool) when present; for native
        // boost_command / report_command spans cmd.name is empty so
        // fall back to span.name which is the operation label like
        // "boost report".
        const display = rawCmd || op || type;
        const cleaned = repo.replace(/^\/\/[^/]+\//, "");
        const ownerSeg = cleaned.split("/").filter(Boolean)[0] ?? "";
        const owner = ownerSeg.toLowerCase();
        const key = `${type}::${cleaned}::${display}`;
        const lastSeen = toBucketISODate(r.last_seen ?? "");
        const prev = byRepoAllMap.get(key);
        if (prev) {
          prev.runs += Number(r.runs) || 0;
          if (lastSeen > prev.lastSeen) prev.lastSeen = lastSeen;
        } else {
          byRepoAllMap.set(key, {
            type,
            cmd: display,
            rawCmd: rawCmd || undefined,
            repo: cleaned,
            owner,
            runs: Number(r.runs) || 0,
            lastSeen,
          });
        }
      }
    };
    ingestByRepoAll(cmdsByRepo.data);
    if (cxEnabled) ingestByRepoAll(cxCmdsByRepo.data);
    const byRepoAll = Array.from(byRepoAllMap.values()).sort(
      (a, b) => b.runs - a.runs,
    );

    return { rows: Array.from(byDomain.values()), global, byRepo, byRepoAll };
  }, [
    cmds.data,
    delegated.data,
    unsupp.data,
    unsuppRepo.data,
    cmdsByRepo.data,
    cxEnabled,
    cxCmds.data,
    cxDelegated.data,
    cxUnsupp.data,
    cxUnsuppRepo.data,
    cxCmdsByRepo.data,
  ]);

  return (
    <Widget
      title={`Command Coverage by Company${cxEnabled ? " · +Coralogix" : ""}`}
      description={
        cxEnabled
          ? "Wrapped (supported) vs delegated (passthrough) per @domain, merged across Groundcover and Coralogix. Delegated spans usually lack session.user_email — the 'All companies' focus card shows the global support backlog (cmd.name × repo count). When a company is picked we also surface delegated runs in repos whose owner heuristically matches the @domain (e.g. JFROG/* under @jfrog.com)."
          : "Wrapped (supported) vs delegated (passthrough) per @domain. Delegated spans rarely carry session.user_email, so the 'All companies' focus card shows the global support backlog (cmd.name × repo count); picking a company also surfaces delegated runs in repos whose owner heuristically matches the @domain. Flip the header toggle to merge in Coralogix's long tail of pre-migration binaries."
      }
      query={
        cxEnabled
          ? `# Groundcover\n${QUERIES.commandsByDomain}\n\n${QUERIES.delegatedCommandsByDomain}\n\n${QUERIES.unsupportedCommands}\n\n${QUERIES.unsupportedByRepo}\n\n${QUERIES.commandsByRepoBreakdown}\n\n# Coralogix\n${CX_QUERIES.commandsByDomain}\n\n${CX_QUERIES.delegatedCommandsByDomain}\n\n${CX_QUERIES.unsupportedCommands}\n\n${CX_QUERIES.unsupportedByRepo}\n\n${CX_QUERIES.commandsByRepoBreakdown}`
          : `${QUERIES.commandsByDomain}\n\n${QUERIES.delegatedCommandsByDomain}\n\n${QUERIES.unsupportedCommands}\n\n${QUERIES.unsupportedByRepo}\n\n${QUERIES.commandsByRepoBreakdown}`
      }
      isLoading={
        cmds.isLoading ||
        delegated.isLoading ||
        unsupp.isLoading ||
        unsuppRepo.isLoading ||
        cmdsByRepo.isLoading ||
        (cxEnabled &&
          (cxCmds.isLoading ||
            cxDelegated.isLoading ||
            cxUnsupp.isLoading ||
            cxUnsuppRepo.isLoading ||
            cxCmdsByRepo.isLoading))
      }
      error={
        (cmds.error as Error | null) ??
        (delegated.error as Error | null) ??
        (unsupp.error as Error | null) ??
        (unsuppRepo.error as Error | null) ??
        (cmdsByRepo.error as Error | null) ??
        (cxEnabled
          ? ((cxCmds.error as Error | null) ??
            (cxDelegated.error as Error | null) ??
            (cxUnsupp.error as Error | null) ??
            (cxUnsuppRepo.error as Error | null) ??
            (cxCmdsByRepo.error as Error | null))
          : null)
      }
    >
      <CommandCoverage
        rows={rows}
        globalUnsupported={global}
        unsupportedByRepo={byRepo}
        commandsByRepo={byRepoAll}
      />
    </Widget>
  );
}

// Strip a venv-style absolute path so chips read as the binary name.
// Kept in sync with the same helper in components/CommandCoverage.tsx.
function basename(cmd: string): string {
  if (!cmd) return cmd;
  const i = cmd.lastIndexOf("/");
  return i < 0 ? cmd : cmd.slice(i + 1);
}

// MaskEmail's local-part hash, expressed in the browser. Must match
// internal/tracing/user_email.go:MaskEmail — SHA-256 of the
// lowercased local part, hex-encoded, truncated to 12 chars. We use
// it client-side to intersect the install email list against the
// masked session.user_email list, which is the only ratio that makes
// sense to compute (raw install vs raw active mixes two attribution
// paths and looks artificially low).
async function sha256Hex12(input: string): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    // Browser without subtleCrypto (e.g. http insecure context).
    // Return empty so matches simply don't happen — better than
    // throwing inside the render path.
    return "";
  }
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  let hex = "";
  for (const b of new Uint8Array(buf)) hex += b.toString(16).padStart(2, "0");
  return hex.slice(0, 12);
}

// Local helper duplicated from the company widget — extracting it
// into a shared util would entangle the widgets with a new module
// import for one tiny function; keep it local for now.
function domainOf(raw: string | undefined | null): string | null {
  const email = (raw ?? "").toLowerCase().trim();
  if (!email || email.startsWith("gc-demo-dev-")) return null;
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return null;
  return email.slice(at + 1);
}

// ── CI/CD adoption by repository / organization ──────────────────────

interface RepoQueryRow {
  repo: string;
  spans: number;
  commands: number;
  ci_spans: number;
  ci_commands: number;
  conversations: number;
  users: number;
  workflows: number;
  last_workflow: string;
  last_seen: string | number;
}

// vcs.repository.name shows up in a couple of shapes:
//   - "owner/repo" (the canonical GitHub form)
//   - "//git@host/owner/repo" (Bitbucket/internal git URL leakage)
//   - "_git/repo" (Azure DevOps URL fragments — no usable owner)
//   - "sha256:…" (corrupted/unrecoverable)
// We normalize to lower-case "owner/repo" and drop the unparseable forms
// so the owner grouping doesn't double-count or invent fake orgs.
// Map a (lowercased) repo owner to a customer @domain when we can.
// Layered heuristic so common shapes line up sensibly:
//   1. owner === domain with dots replaced by hyphens
//      (litt-security → litt.security ✓, jfrog-co-il → jfrog.co.il ✓)
//   2. owner === SLD of a known install/session @domain
//      (jfrog ← JFROG, jfrog → jfrog.com when @jfrog.com is known)
//   3. owner startsWith SLD + "-" (jfrog-fastci → @jfrog.com)
//   4. owner contains a "-" but didn't match → synthetic
//      hyphen-to-dot @domain (so litt-security still becomes
//      @litt.security even when nobody installed)
//   5. single-word unknown owner → bare owner (display as "owner/")
// `knownDomains` is the set the caller already has from email
// attribution. We never invent a new "real" domain; we either match
// or fall back to either a synthetic hyphen-to-dot domain or the raw
// owner — both honest about not having an email signal.
function inferDomain(owner: string, knownDomains: Set<string>): string {
  const o = owner.toLowerCase();
  if (!o) return o;
  for (const d of knownDomains) {
    if (o === d.replace(/\./g, "-")) return d;
  }
  for (const d of knownDomains) {
    if (d.split(".")[0] === o) return d;
  }
  for (const d of knownDomains) {
    const sld = d.split(".")[0];
    if (sld && o.startsWith(sld + "-")) return d;
  }
  if (o.includes("-")) return o.replace(/-/g, ".");
  return o;
}

function normalizeRepo(raw: string): { owner: string; repo: string } | null {
  if (!raw) return null;
  let s = raw.trim();
  if (s.startsWith("sha256:") || s.startsWith("_git/")) return null;
  // Strip leading "//host/" prefix from internal git URLs.
  s = s.replace(/^\/\/[^/]+\//, "");
  const parts = s.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0].toLowerCase();
  const repo = parts.slice(1).join("/");
  return { owner, repo: `${owner}/${repo.toLowerCase()}` };
}

function RepoAdoptionWidget({
    range,
  cxEnabled,
}: {
  range: AdoptionRange;
  cxEnabled: boolean;
}) {
  // Same trick as the company widget: discover repos all-time so a
  // project that's been silent for a few weeks stays in the org
  // dropdown, but count activity inside the user's selected window so
  // the numbers tell the truth about "right now". We merge by repo
  // name, taking activity from the window query and falling back to
  // the all-time row for last_seen / last_workflow when the repo
  // wasn't touched in the window.
  const all = useGroundcoverQuery<RepoQueryRow>(
    "repoAdoptionAll",
    QUERIES.repoAdoption,
    "all",
  );
  const windowed = useGroundcoverQuery<RepoQueryRow>(
    "repoAdoption",
    QUERIES.repoAdoption,
    range,
  );
  const cxAll = useCoralogixQuery<RepoQueryRow>(
    "repoAdoptionAll",
    CX_QUERIES.repoAdoption,
    "all",
    { enabled: cxEnabled },
  );
  const cxWindowed = useCoralogixQuery<RepoQueryRow>(
    "repoAdoption",
    CX_QUERIES.repoAdoption,
    range,
    { enabled: cxEnabled },
  );

  const rows = useMemo<RepoRow[]>(() => {
    const byRepo = new Map<string, RepoRow>();
    const ingest = (
      r: RepoQueryRow,
      scope: "all" | "window",
      mode: "set" | "add",
    ) => {
      const norm = normalizeRepo(r.repo);
      if (!norm) return;
      const prev = byRepo.get(norm.repo);
      if (!prev) {
        byRepo.set(norm.repo, {
          repo: norm.repo,
          owner: norm.owner,
          spans: scope === "window" ? Number(r.spans) || 0 : 0,
          commands: scope === "window" ? Number(r.commands) || 0 : 0,
          ciSpans: scope === "window" ? Number(r.ci_spans) || 0 : 0,
          ciCommands: scope === "window" ? Number(r.ci_commands) || 0 : 0,
          conversations:
            scope === "window" ? Number(r.conversations) || 0 : 0,
          users: scope === "window" ? Number(r.users) || 0 : 0,
          workflows: Number(r.workflows) || 0,
          lastWorkflow: r.last_workflow ?? "",
          lastSeen: toBucketISODate(r.last_seen),
        });
        return;
      }
      if (scope === "window") {
        // For the primary (Groundcover) window pass we overwrite so a
        // stale all-time row can't leak into per-window totals. For the
        // Coralogix window pass we ADD on top, producing a UNION view
        // when both backends have data for the same repo.
        if (mode === "set") {
          prev.spans = Number(r.spans) || 0;
          prev.commands = Number(r.commands) || 0;
          prev.ciSpans = Number(r.ci_spans) || 0;
          prev.ciCommands = Number(r.ci_commands) || 0;
          prev.conversations = Number(r.conversations) || 0;
          prev.users = Number(r.users) || 0;
        } else {
          prev.spans += Number(r.spans) || 0;
          prev.commands += Number(r.commands) || 0;
          prev.ciSpans += Number(r.ci_spans) || 0;
          prev.ciCommands += Number(r.ci_commands) || 0;
          prev.conversations += Number(r.conversations) || 0;
          prev.users += Number(r.users) || 0;
        }
        const ws = toBucketISODate(r.last_seen);
        if (ws > prev.lastSeen) prev.lastSeen = ws;
        if (r.last_workflow) prev.lastWorkflow = r.last_workflow;
        // Coralogix's workflow distinct-count is more accurate today
        // (older binaries actually emitted workflow.name); take the
        // bigger of the two.
        const wc = Number(r.workflows) || 0;
        if (wc > prev.workflows) prev.workflows = wc;
      }
    };

    for (const r of all.data ?? []) ingest(r, "all", "set");
    for (const r of windowed.data ?? []) ingest(r, "window", "set");
    if (cxEnabled) {
      for (const r of cxAll.data ?? []) ingest(r, "all", "add");
      for (const r of cxWindowed.data ?? []) ingest(r, "window", "add");
    }
    return Array.from(byRepo.values());
  }, [all.data, windowed.data, cxEnabled, cxAll.data, cxWindowed.data]);

  return (
    <Widget
      title={`CI/CD Adoption by Repository${cxEnabled ? " · +Coralogix" : ""}`}
      description={
        cxEnabled
          ? "Groundcover + Coralogix UNION. The Coralogix feed includes pre-migration Boost binaries that did emit workflow.name, so this view surfaces real CI activity the Groundcover-only view is missing. Coralogix's DataPrime caps a single query at 192h, so the CX contribution is the last 8 days regardless of the selected window."
          : "Boost activity grouped by git repo owner (vcs.repository.name) — discovered across the widest history we have so repos stay listed even if they were quiet in the selected window. Pre-migration binaries that ship to Coralogix are NOT included; flip the header toggle to merge them in."
      }
      query={
        cxEnabled
          ? `# Groundcover\n${QUERIES.repoAdoption}\n\n# Coralogix\n${CX_QUERIES.repoAdoption}`
          : QUERIES.repoAdoption
      }
      isLoading={
        all.isLoading ||
        windowed.isLoading ||
        (cxEnabled && (cxAll.isLoading || cxWindowed.isLoading))
      }
      error={
        (all.error as Error | null) ??
        (windowed.error as Error | null) ??
        (cxEnabled
          ? ((cxAll.error as Error | null) ?? (cxWindowed.error as Error | null))
          : null)
      }
    >
      <RepoAdoption rows={rows} />
    </Widget>
  );
}

// ── Adoption trend per company (daily active users per @domain) ──────

interface CompanyTrendRow {
  user_email: string;
  commands: number;
  day: string | number;
}

const TOP_COMPANIES_DEFAULT = 6;

function CompanyTrendWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<CompanyTrendRow>(
    "commandsByUserPerDay",
    QUERIES.commandsByUserPerDay,
    range,
  );

  const [metric, setMetric] = useState<"users" | "commands">("users");
  const [selected, setSelected] = useState<string>("");

  const { points, domains, totals } = useMemo(() => {
    if (!data) {
      return {
        points: [] as CompanyTrendPoint[],
        domains: [] as string[],
        totals: new Map<string, { users: Set<string>; commands: number }>(),
      };
    }
    // Bucket (day, @domain) so each day gets one chart row keyed by
    // domain. Active users are unique masked emails per (day, domain);
    // commands sum the per-user counts. We also build per-domain totals
    // so the dropdown can sort companies by activity and the chart can
    // pick the most-active N.
    const byDay = new Map<
      string,
      Map<string, { users: Set<string>; commands: number }>
    >();
    const perDomain = new Map<
      string,
      { users: Set<string>; commands: number }
    >();

    for (const r of data) {
      const email = (r.user_email ?? "").toLowerCase();
      const at = email.lastIndexOf("@");
      if (at <= 0 || at === email.length - 1) continue;
      const domain = email.slice(at + 1);
      const day = toBucketISODate(r.day);
      const commands = Number(r.commands) || 0;
      if (!byDay.has(day)) byDay.set(day, new Map());
      const dayMap = byDay.get(day)!;
      if (!dayMap.has(domain)) {
        dayMap.set(domain, { users: new Set(), commands: 0 });
      }
      const dayBucket = dayMap.get(domain)!;
      dayBucket.users.add(email);
      dayBucket.commands += commands;
      if (!perDomain.has(domain)) {
        perDomain.set(domain, { users: new Set(), commands: 0 });
      }
      const dt = perDomain.get(domain)!;
      dt.users.add(email);
      dt.commands += commands;
    }

    const allDomains = Array.from(perDomain.entries())
      .sort((a, b) => b[1].commands - a[1].commands)
      .map(([d]) => d);

    const days = Array.from(byDay.keys()).sort();
    const points: CompanyTrendPoint[] = days.map((day) => {
      const row: CompanyTrendPoint = { day };
      const dayMap = byDay.get(day)!;
      for (const domain of allDomains) {
        const b = dayMap.get(domain);
        row[domain] =
          metric === "users" ? (b?.users.size ?? 0) : (b?.commands ?? 0);
      }
      return row;
    });

    return { points, domains: allDomains, totals: perDomain };
  }, [data, metric]);

  // Decide which series to actually plot: either everyone the user
  // picked from the dropdown, or the top-N by command volume so the
  // chart stays readable when many companies show up.
  const visibleDomains = useMemo(() => {
    if (selected !== "") return domains.filter((d) => d === selected);
    return domains.slice(0, TOP_COMPANIES_DEFAULT);
  }, [domains, selected]);

  return (
    <Widget
      title="Adoption Trend by Company"
      description="Daily active users (distinct masked session.user_email) per @domain across wrapped commands. Switch the dropdown to a single company to zoom in, or toggle commands to plot raw volume instead."
      query={QUERIES.commandsByUserPerDay}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <div className="company-trend-controls">
        <div className="company-trend-control">
          <label className="company-select-label" htmlFor="company-trend-domain">
            Company
          </label>
          <select
            id="company-trend-domain"
            className="company-select"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">
              Top {TOP_COMPANIES_DEFAULT} by activity
            </option>
            {domains.map((d) => {
              const t = totals.get(d);
              return (
                <option key={d} value={d}>
                  {d} · {t?.users.size ?? 0} active · {t?.commands ?? 0} cmds
                </option>
              );
            })}
          </select>
        </div>
        <div className="company-trend-control">
          <label className="company-select-label">Metric</label>
          <div className="metric-toggle" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={metric === "users"}
              className={`metric-toggle-btn ${metric === "users" ? "active" : ""}`}
              onClick={() => setMetric("users")}
            >
              Active users
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={metric === "commands"}
              className={`metric-toggle-btn ${metric === "commands" ? "active" : ""}`}
              onClick={() => setMetric("commands")}
            >
              Commands
            </button>
          </div>
        </div>
      </div>
      <CompanyTrendChart
        data={points}
        domains={visibleDomains}
        metric={metric}
      />
    </Widget>
  );
}

// ── Coding agent distribution (conversations per agent) ───────────────

interface AgentTypeRow {
  agent: string;
  conversations: number;
}

function AgentTypesWidget({ range }: { range: AdoptionRange }) {
  const { data, isLoading, error } = useGroundcoverQuery<AgentTypeRow>(
    "agentTypes",
    QUERIES.agentTypes,
    range,
  );

  const items = useMemo<BarListItem[]>(() => {
    if (!data) return [];
    return data
      .filter((r) => r.agent)
      .map((r) => ({ label: r.agent, value: Number(r.conversations) || 0 }));
  }, [data]);

  return (
    <Widget
      title="Coding Agents"
      description="Distinct conversations per agent. We label a conversation with whichever session.agent_type its spans carry (Cursor + Claude Code propagate it via hookmeta today). Conversations with no agent tag — Codex, Gemini, Windsurf, raw shell, etc. — bucket into 'unknown', so this doubles as a coverage indicator: shrinking 'unknown' is the goal."
      query={QUERIES.agentTypes}
      isLoading={isLoading}
      error={error as Error | null}
    >
      <BarList items={items} valueLabel="conversations" />
    </Widget>
  );
}
