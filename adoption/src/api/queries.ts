// gcQL queries for the Boost adoption dashboard.
//
// All queries are scoped to spans emitted by the boost binary
// (`service.name:boost`). The Groundcover trace store exposes span
// attributes as top-level fields (no `$d.tags['x']` indirection like
// DataPrime), so e.g. the DataPrime predicate
// `$d.tags['span.type'] == 'terms_acceptance'` collapses to the gcQL
// filter `span.type:terms_acceptance`.
//
// User-identification rationale
// -----------------------------
// Boost emits two user-identifying tags, but only one is reliable:
//
//   - `user.email` lives ONLY on `terms_acceptance` spans, which are
//     emitted exactly once per `boost init` from the user's git config
//     (see internal/tracing/user_email.go). This covers every human who
//     ever installed Boost, regardless of how they invoke it later.
//     Shipped IN THE CLEAR.
//
//   - `session.user_email` lives on command spans but is set ONLY when
//     the command was launched through Cursor's hookmeta path
//     (BOOST_HOOK_META env var), and is shipped MASKED as
//     `<short_sha256(local)>@<domain>` (see tracing.MaskEmail). The hash
//     is deterministic so distinct-user counts still work, but the raw
//     address is not recoverable from telemetry. The domain (everything
//     after the @) is preserved verbatim, which lets us slice usage by
//     company even though the local part is opaque.
//
// All "unique users" widgets below use `user.email` from terms_acceptance
// spans. Per-day activity widgets count the underlying signal directly
// (commands run, conversations seen) since we can't reliably attribute
// each span back to a user yet.
//
// Daily rollups
// -------------
// gcQL has no `roundTime()` function; instead we group by `_time:1d`,
// which buckets rows into 1-day windows and surfaces the bucket
// timestamp as `_bucket_timestamp`. We rename that to `day` so consumers
// can keep using the same field name they did under DataPrime.

const BOOST = "service.name:boost";
const TERMS = "span.type:terms_acceptance";
const HAS_USER_EMAIL = `user.email:"*"`;

// gc-demo-dev-* are synthetic identities the team uses for load tests
// and demo recordings. Exclude them everywhere so the dashboard shows
// only real adoption signal. The negation runs against the clear-text
// address on terms_acceptance spans (user.email); the masked
// session.user_email on command spans hashes the local part, so the
// `gc-demo-dev-` prefix never survives there and no second filter is
// needed for command spans.
const NOT_DEMO_USER = `-user.email:"gc-demo-dev-*"`;

const IS_LEGACY_WRAPPED_COMMAND =
  `(span.type:command AND (cmd.name:"*" OR cmd.stdout_before_bytes:"*" OR cmd.stdout_after_bytes:"*"))`;
const IS_WRAPPED_COMMAND =
  `(span.type:wrapped_command OR ${IS_LEGACY_WRAPPED_COMMAND})`;
const IS_BOOST_COMMAND = "span.type:boost_command";
const IS_BOOST_COMMAND_ACTIVITY = `(${IS_WRAPPED_COMMAND} OR ${IS_BOOST_COMMAND})`;

export const QUERIES = {
  // ── Headline numbers ────────────────────────────────────────────────

  // Distinct humans who installed Boost (i.e. accepted terms) in window.
  // Sourced from terms_acceptance spans — the one tag every install emits.
  totalUsers: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER}
| stats count_uniq(user.email) as users
| limit 1`,

  // Distinct conversation.id values seen in the window. Each agent
  // conversation that touched Boost shows up exactly once.
  totalConversations: `${BOOST} AND conversation.id:"*"
| stats count_uniq(conversation.id) as conversations
| limit 1`,

  // Per-user roll-up backing the "Unique Users" drill-down: every
  // distinct user.email seen on a terms_acceptance span in the window,
  // with first/last seen timestamps, total acceptances and the most
  // recent boost.version we recorded for them. Sorted newest install
  // first so the latest acquired user is on top.
  // String-valued tags (`user.email.source`, `boost.version`) come
  // through `row_max(_time, …)` because gcQL `max()` only aggregates
  // numeric / timestamp fields. `row_max` picks the value present on
  // the latest row in the group, which matches DataPrime's lexical
  // `max()` for these tags in practice (every install reports the
  // same source/version on its terms_acceptance span).
  usersList: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER}
| stats by (user.email)
    min(_time) as first_seen,
    max(_time) as last_seen,
    count() as acceptances,
    row_max(_time, user.email.source) as source,
    row_max(_time, boost.version) as latest_version
| rename user.email as email
| sort by (first_seen desc)
| limit 200`,

  // Total wrapped command spans (every external tool invocation Boost handled).
  // Includes legacy span.type=command rows that carried wrapped-tool attributes
  // before the wrapped_command / boost_command taxonomy split.
  totalCommands: `${BOOST} AND ${IS_WRAPPED_COMMAND}
| stats count() as commands
| limit 1`,

  // Total bytes of stdout we ate vs forwarded across every wrapped command
  // span that recorded both sides of the filter. The headline story
  // converts this to an approximate token count (4 chars ≈ 1 token, the
  // industry rule of thumb the boost-telemetry skill uses).
  totalTokensSaved: `${BOOST} AND ${IS_WRAPPED_COMMAND} AND cmd.stdout_before_bytes:"*" AND cmd.stdout_after_bytes:"*"
| stats sum(cmd.stdout_before_bytes) as before_bytes,
        sum(cmd.stdout_after_bytes) as after_bytes
| limit 1`,

  // Distinct user.email values seen at terms acceptance, returned one row
  // per email. The story computes "companies" client-side by counting
  // distinct domains (everything after the @) — gcQL doesn't give us
  // a clean string-split, and we already cap installs at 1000.
  companyEmails: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER}
| stats by (user.email) count() as c
| rename user.email as email
| limit 1000`,

  // Per-user activity across ALL Boost span types, not just wrapped
  // commands. We split the activity into:
  //
  //   - native_commands    : boost_command spans (the user ran a native
  //     boost CLI subcommand — boost init / report / skill / query /
  //     bug-report). This is the missing column that previously made
  //     audiocodes / gmail show "0 commands" even though their users
  //     had clearly invoked boost.
  //   - wrapped_commands   : wrapped_command spans (boost intercepted
  //     an external CLI like `go test`, `npm install`, `kubectl …`).
  //     This is the value-add filtering surface; comes with stdout
  //     byte counts so we can compute a token-saving ratio.
  //   - delegated_commands : span.type=delegated spans (unknown
  //     subcommand forwarded to PATH with no filter — e.g. `boost nx`).
  //     Drives the `Command Coverage by Company` widget below; every
  //     delegated invocation is a candidate for adding native support.
  //   - ci_commands / agent_commands : subsets of wrapped_commands by
  //     execution context (GitHub Actions vs Cursor / Claude Code).
  //   - before_bytes / after_bytes : stdout volume before vs after
  //     Boost's filter pipeline ran. Recorded only on wrapped
  //     commands; the (before - after) / before ratio drives the
  //     coverage widget's "Saving %" column.
  //
  // Consumers split the local part off the masked `session.user_email`
  // and sum per @domain to drive the company-adoption widget.
  commandsByDomain: `${BOOST} AND session.user_email:"*@*"
| stats by (session.user_email)
    count() as total_spans,
    count() if (${IS_BOOST_COMMAND}) as native_commands,
    count() if (${IS_WRAPPED_COMMAND}) as wrapped_commands,
    count() if (span.type:delegated) as delegated_commands,
    count() if (${IS_WRAPPED_COMMAND} AND workflow.name:"*") as ci_commands,
    count() if (${IS_WRAPPED_COMMAND} AND session.agent_type:"*") as agent_commands,
    sum(cmd.stdout_before_bytes) as before_bytes,
    sum(cmd.stdout_after_bytes) as after_bytes,
    count_uniq(conversation.id) as conversations,
    max(_time) as last_seen
| rename session.user_email as user_email
| sort by (wrapped_commands desc, native_commands desc, total_spans desc)
| limit 2000`,

  // Per-(user, cmd) breakdown of delegated invocations. Powers the
  // per-company drill-down in the coverage widget when a domain is
  // selected. Most delegated spans in production today lack
  // session.user_email (internal/cli/execute.go skips the identity
  // fallback on the delegated path), so this feed is sparse —
  // unsupportedCommands + unsupportedByRepo below are the heavy
  // lifters for surfacing the support backlog.
  delegatedCommandsByDomain: `${BOOST} AND span.type:delegated AND session.user_email:"*@*" AND cmd.name:"*"
| stats by (session.user_email, cmd.name)
    count() as runs,
    max(_time) as last_seen
| rename session.user_email as user_email, cmd.name as cmd
| sort by (runs desc)
| limit 5000`,

  // Global "what should we add filter support for" ranking. Every
  // delegated invocation with a cmd.name, regardless of whether
  // session.user_email is set. `repos` counts how many distinct
  // projects hit each command, which is a better priority signal
  // than raw run count for tools like `make` that one repo can
  // hammer.
  unsupportedCommands: `${BOOST} AND span.type:delegated AND cmd.name:"*"
| stats by (cmd.name)
    count() as runs,
    count_uniq(vcs.repository.name) as repos,
    count_uniq(session.user_email) as users,
    max(_time) as last_seen
| rename cmd.name as cmd
| sort by (runs desc)
| limit 200`,

  // Per-(cmd, repo) breakdown of delegated invocations. The widget
  // uses this for two things: (1) drill-down on a global "top
  // unsupported" entry (`which repos run nx?`), and (2) heuristic
  // company attribution — split each repo by its owner segment and
  // bucket runs under repos whose owner matches a known email
  // @domain ('jfrog/...' under @jfrog.com, etc.).
  unsupportedByRepo: `${BOOST} AND span.type:delegated AND cmd.name:"*" AND vcs.repository.name:"*"
| stats by (cmd.name, vcs.repository.name)
    count() as runs,
    max(_time) as last_seen
| rename cmd.name as cmd, vcs.repository.name as repo
| sort by (runs desc)
| limit 5000`,

  // Same shape as `unsupportedByRepo` but covers ALL command activity
  // (wrapped + delegated + native boost commands), not just delegated.
  // The coverage widget uses this to surface activity attributable to
  // a company via repo owner even when session.user_email is absent.
  //
  // Concrete reason this exists: an installer that ran `boost init`
  // on a versioned repo will produce wrapped_command + boost_command
  // spans tagged with `vcs.repository.name` but typically no
  // `session.user_email` (Cursor hookmeta only fills that in for the
  // agent path). Without this feed the company-focus card shows
  // "1 command" even when the underlying repo has 10+ Boost
  // invocations — see @litt.security at the time of writing
  // (1 pnpm via session_email, 2 boost report + 10 report_command
  // child spans only via repo-owner).
  //
  // `type` is the raw span.type ('wrapped_command', 'boost_command',
  // 'delegated', or 'report_command') so the consumer can render a
  // chip like "boost report · 2" alongside "pnpm · 1".
  //
  // For native boost commands `cmd.name` is empty, so we also pull
  // `span.name` (the OTEL span name, e.g. "boost report") as a fallback
  // display label. The consumer prefers cmd.name when present and
  // falls back to span.name otherwise.
  commandsByRepoBreakdown: `${BOOST} AND vcs.repository.name:"*" AND (${IS_WRAPPED_COMMAND} OR ${IS_BOOST_COMMAND} OR span.type:delegated OR span.type:report_command)
| stats by (vcs.repository.name, span.type, cmd.name, span.name)
    count() as runs,
    max(_time) as last_seen
| rename vcs.repository.name as repo, cmd.name as cmd, span.type as type, span.name as op
| sort by (runs desc)
| limit 10000`,

  // Per-day activity per masked user across ALL boost spans (not just
  // wrapped commands), so the company trend chart can plot even
  // companies whose users only run skills / prompts. Client-side we
  // bucket (day, @domain) and choose whether to plot active users or
  // raw activity. The trend stays expressive because each line is the
  // daily distinct masked emails behind a single domain.
  commandsByUserPerDay: `${BOOST} AND session.user_email:"*@*"
| stats by (_time:1d, session.user_email)
    count() as commands
| rename _bucket_timestamp as day, session.user_email as user_email
| sort by (day asc)
| limit 10000`,

  // Per-repository activity, attributed via the `vcs.repository.name`
  // resource attribute Boost auto-collects on every span (sourced from
  // git remote in local runs, from GitHub workflow context in CI — see
  // internal/tracing/vcs.go). The repo string is "owner/repo", which
  // the consumer normalizes (strip Bitbucket/Azure prefixes, fold case)
  // and groups by the owner segment so the dashboard can show
  // CI/CD-style adoption per organization in addition to per repo.
  // `ci_spans` measures the slice attributable to GitHub-Actions
  // workflows (where boost emits the workflow.name attribute);
  // everything else is local-dev activity inside a versioned project.
  repoAdoption: `${BOOST} AND vcs.repository.name:"*"
| stats by (vcs.repository.name)
    count() as spans,
    count() if (${IS_WRAPPED_COMMAND}) as commands,
    count() if (workflow.name:"*") as ci_spans,
    count() if (${IS_WRAPPED_COMMAND} AND workflow.name:"*") as ci_commands,
    count_uniq(conversation.id) as conversations,
    count_uniq(session.user_email) as users,
    count_uniq(workflow.name) as workflows,
    row_max(_time, workflow.name) as last_workflow,
    max(_time) as last_seen
| rename vcs.repository.name as repo
| sort by (commands desc, spans desc)
| limit 500`,

  // ── Trends ──────────────────────────────────────────────────────────

  // Users whose first terms_acceptance fell on each day in the window.
  // Approximates "new installs" — a user is counted on the day we first
  // saw them, not on subsequent re-acceptances. Two-stage stats: pin
  // each user to their first-seen timestamp, then bucket those first-
  // seen timestamps by day.
  newUsersPerDay: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER}
| stats by (user.email) min(_time) as first_seen
| stats by (first_seen:1d) count() as new_users
| rename _bucket_timestamp as day
| sort by (day asc)
| limit 365`,

  // Daily activity volume: how many wrapped commands ran and how many
  // distinct conversations touched Boost. Two series on one chart.
  activityPerDay: `${BOOST} AND ${IS_WRAPPED_COMMAND}
| stats by (_time:1d)
    count() as commands,
    count_uniq(conversation.id) as conversations
| rename _bucket_timestamp as day
| sort by (day asc)
| limit 365`,

  // ── Breakdowns ──────────────────────────────────────────────────────

  // Which underlying tools users wrap with Boost the most. Top 12.
  topCommands: `${BOOST} AND ${IS_WRAPPED_COMMAND} AND cmd.name:"*"
| stats by (cmd.name) count() as runs
| rename cmd.name as cmd
| sort by (runs desc)
| limit 12`,

  // Which Boost versions our users are actually on (terms_acceptance
  // spans tag the binary version). Tells us how fast updates roll out.
  versionDistribution: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER} AND boost.version:"*"
| stats by (boost.version) count_uniq(user.email) as users
| rename boost.version as version
| sort by (users desc)
| limit 12`,

  // Which operating systems our users run Boost on.
  osDistribution: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER} AND os.type:"*"
| stats by (os.type) count_uniq(user.email) as users
| rename os.type as os
| sort by (users desc)
| limit 50`,

  // How we identified each user (git_global, env:EMAIL, …). A high share
  // of `git_global` means our identity collection is healthy; lots of
  // env-fallbacks would suggest users without git configured.
  emailSourceMix: `${BOOST} AND ${TERMS} AND ${HAS_USER_EMAIL} AND ${NOT_DEMO_USER} AND user.email.source:"*"
| stats by (user.email.source) count_uniq(user.email) as users
| rename user.email.source as source
| sort by (users desc)
| limit 50`,

  // Distinct conversations per coding agent. We tag command spans with
  // `session.agent_type` whenever the invocation arrived through an
  // agent's hookmeta path (currently Cursor + Claude Code). For each
  // conversation.id we pick the most-recent agent_type seen on its spans
  // (max() over a string just picks one — every span in a conversation
  // shares the same agent), then bucket those conversations by agent.
  //
  // gcQL has no `if (cond, a, b)` ternary, so conversations that never
  // carried an agent_type tag come back with an empty `session.agent_type`
  // group key. The consumer maps that empty bucket to "unknown" — which
  // is where coverage is missing because the calling agent doesn't
  // propagate hookmeta yet (Codex CLI, Gemini, Windsurf, raw shell, …).
  agentTypes: `${BOOST} AND ${IS_BOOST_COMMAND_ACTIVITY} AND conversation.id:"*"
| stats by (conversation.id) row_max(_time, session.agent_type) as agent_type
| stats by (agent_type) count() as conversations
| rename agent_type as agent
| sort by (conversations desc)
| limit 50`,
} as const;
