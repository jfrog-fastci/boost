// gcQL queries for bundled `boost skill` and `boost query` usage,
// plus `boost bug-report` telemetry.
//
// Filter style matches adoption `queries.ts`: scope to spans emitted by
// the boost binary (`service.name:boost`). Span names exported through
// OTLP land on the `span.name` field in Groundcover (e.g.
// `boost init`, `boost report`, `boost query`, `boost query SELECT …`).
// `CommandSpanName` may suffix the first non-flag SQL tokens onto
// `boost query`, so we match the prefix with a wildcard rather than the
// exact name.
//
// Two gcQL conventions worth flagging:
//
//   - `max(field)` works only on numeric / timestamp fields in gcQL. For
//     "pick a representative string value when grouping", we use
//     `row_max(_time, field)` (the value on the most-recent row) or
//     `row_any(field)` (any one value). DataPrime's `max($d.tags['x'])`
//     mapped to gcQL `row_max(_time, x)` for our purposes.
//   - There is no `if(cond, a, b)` ternary. For "surface = boost skill |
//     boost query | boost bug-report"-style splits we build the table
//     via three filtered branches glued together with `| union (...)`,
//     stamping the literal surface label onto each branch with
//     `| format 'label' as surface`.

const BOOST = "service.name:boost";
const BOOST_CMD = "span.type:boost_command";

/** Bundled `boost skill` invocations (CommandSpanName may suffix args, so use prefix match). */
const OP_SKILL = `span.name:"boost skill*"`;

/** Native `boost query` — span name is `boost query` plus optional SQL tokens. */
const OP_QUERY = `span.name:"boost query*"`;

/** Auto troubleshooting reports emitted as `boost bug-report ...`. */
const OP_BUG_REPORT = `span.name:"boost bug-report*"`;

export const SKILLS_QUERIES = {
  /** Per-day `boost skill` invocations. */
  skillInvocationsByDay: `${BOOST} AND ${BOOST_CMD} AND ${OP_SKILL}
| stats by (_time:1d) count() as invocations
| rename _bucket_timestamp as day
| sort by (day asc)
| limit 365`,

  /** Per-day `boost query` invocations (any SQL / --show-schema variant). */
  queryInvocationsByDay: `${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY}
| stats by (_time:1d) count() as invocations
| rename _bucket_timestamp as day
| sort by (day asc)
| limit 365`,

  /** Headline: bundled skill runs in the window. */
  skillTotal: `${BOOST} AND ${BOOST_CMD} AND ${OP_SKILL}
| stats count() as runs
| limit 1`,

  /** Headline: query CLI runs in the window. */
  queryTotal: `${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY}
| stats count() as runs
| limit 1`,

  /** Headline: bug reports generated from troubleshooting flows. */
  bugReportTotal: `${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT}
| stats count() as runs
| limit 1`,

  /**
   * Surface split: bundled `boost skill`, `boost query`, and
   * troubleshooting `boost bug-report`. gcQL has no `if(cond, a, b)`
   * ternary; we union three filtered counts and stamp each branch with
   * its surface label via `format 'label' as surface`.
   */
  topSurfaces: `${BOOST} AND ${BOOST_CMD} AND ${OP_SKILL}
| stats count() as runs
| format "boost skill (bundled)" as surface
| union (${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY}
| stats count() as runs
| format "boost query" as surface)
| union (${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT}
| stats count() as runs
| format "boost bug-report" as surface)
| sort by (runs desc)
| limit 10`,

  /** Severity split for bug reports from troubleshooting automation. */
  bugReportsBySeverity: `${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT}
| stats by (bug.severity) count() as reports
| rename bug.severity as severity
| sort by (reports desc)
| limit 50`,

  /**
   * Per-day bug report volume broken down by severity. Powers the
   * timeline chart on the Skills page so we can spot bursts and
   * severity drift over the selected window. One row per
   * (day, severity) bucket; days with no reports are absent and
   * rendered as 0 in the merge step. Spans missing `bug.severity` come
   * back with an empty group key, which the consumer maps to "unknown".
   */
  bugReportsByDaySeverity: `${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT}
| stats by (_time:1d, bug.severity) count() as reports
| rename _bucket_timestamp as day, bug.severity as severity
| sort by (day asc)
| limit 1000`,

  /**
   * Distinct users reporting bugs in the window. Backed by the
   * auto-attached `session.user_email` tag (masked locally; sourced
   * from hookmeta when present, otherwise from `git config user.email`).
   * Older `boost bug-report` spans (before the fallback rolled out for
   * this command) lack the tag, so the counter ramps from ~0.
   */
  bugReportDistinctUsers: `${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT} AND session.user_email:"*"
| stats count_uniq(session.user_email) as users
| limit 1`,

  /** Top recurring bug titles by severity with most recent timestamp. */
  bugReportsByTitle: `${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT}
| stats by (bug.title, bug.severity)
    count() as reports,
    max(_time) as last_seen
| rename bug.title as title, bug.severity as severity
| sort by (reports desc)
| limit 25`,

  /**
   * Ten most recent `boost bug-report` spans in the selected window
   * (one row per span). We group by `(trace_id, span_id)` so each span
   * yields exactly one projected row; the string-valued tags are pulled
   * through with `row_max(_time, …)` since gcQL `max()` only works on
   * numeric / timestamp fields. The `errors` column is the raw
   * `bug.errors` tag — a JSON-encoded array string parsed in the
   * dashboard client.
   */
  recentBugReports: `${BOOST} AND ${BOOST_CMD} AND ${OP_BUG_REPORT}
| stats by (trace_id, span_id)
    max(_time) as reported_at,
    row_max(_time, bug.title) as title,
    row_max(_time, bug.severity) as severity,
    row_max(_time, bug.description) as description,
    row_max(_time, bug.errors) as errors,
    row_max(_time, bug.source_command) as source_command,
    row_max(_time, session.user_email) as user_email
| sort by (reported_at desc)
| limit 10`,

  /** Distinct agent sessions that ran `boost skill` (hookmeta only; often sparse). */
  skillDistinctConversations: `${BOOST} AND ${BOOST_CMD} AND ${OP_SKILL} AND conversation.id:"*"
| stats count_uniq(conversation.id) as conversations
| limit 1`,

  /** Distinct agent sessions that ran `boost query`. */
  queryDistinctConversations: `${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY} AND conversation.id:"*"
| stats count_uniq(conversation.id) as conversations
| limit 1`,

  /**
   * `boost query --show-schema` vs positional SQL (detected on
   * `cmd.line`). gcQL has no ternary, so we union two filtered counts
   * and stamp each branch with its mode label.
   */
  queryModeBreakdown: `${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY} AND cmd.line:*--show-schema*
| stats count() as runs
| format "schema (--show-schema)" as mode
| union (${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY} AND -cmd.line:*--show-schema*
| stats count() as runs
| format "sql (positional)" as mode)
| sort by (runs desc)
| limit 5`,

  /**
   * Per-user breakdown across `boost skill` + `boost query`, joined to
   * the captured agent type so we can answer "which user runs which
   * surface from which client". `session.agent_type` only flows when
   * the agent host propagates hookmeta (Cursor, Claude Code, …); other
   * paths come back with an empty `session.agent_type` group key,
   * which the consumer maps to `unknown`. Earlier spans lack
   * `session.user_email` (the git-config fallback rolled out with this
   * CLI), so rows ramp from ~0.
   */
  usersWithAgentType: `${BOOST} AND ${BOOST_CMD} AND (${OP_SKILL} OR ${OP_QUERY}) AND session.user_email:"*"
| stats by (session.user_email, session.agent_type)
    count() as runs,
    count() if (${OP_SKILL}) as skill_runs,
    count() if (${OP_QUERY}) as query_runs,
    max(_time) as last_seen
| rename session.user_email as user, session.agent_type as agent
| sort by (runs desc)
| limit 50`,

  /**
   * Distinct users running `boost skill`. Counts the masked
   * `session.user_email` that the CLI sets for skill/query roots
   * (hookmeta when present, else a local git-config fallback). Earlier
   * spans (pre-fallback) lack the tag, so this counter ramps from ~0
   * once the new binary rolls out.
   */
  skillDistinctUsers: `${BOOST} AND ${BOOST_CMD} AND ${OP_SKILL} AND session.user_email:"*"
| stats count_uniq(session.user_email) as users
| limit 1`,

  /** Distinct users running `boost query`. Same notes as above. */
  queryDistinctUsers: `${BOOST} AND ${BOOST_CMD} AND ${OP_QUERY} AND session.user_email:"*"
| stats count_uniq(session.user_email) as users
| limit 1`,

  /**
   * Top users by skill+query volume, keyed on the masked email. Local
   * part is a truncated SHA-256, domain is preserved — safe to display
   * in adoption views.
   */
  topUsers: `${BOOST} AND ${BOOST_CMD} AND (${OP_SKILL} OR ${OP_QUERY}) AND session.user_email:"*"
| stats by (session.user_email)
    count() as runs,
    count() if (${OP_SKILL}) as skill_runs,
    count() if (${OP_QUERY}) as query_runs
| rename session.user_email as user
| sort by (runs desc)
| limit 25`,

  /**
   * User-identity coverage: how many skill/query spans actually carry
   * a `session.user_email` tag. Useful as a deployment gauge — when
   * this stays at 0 long after the CLI release, the fallback isn't
   * reaching production.
   */
  userEmailCoverage: `${BOOST} AND ${BOOST_CMD} AND (${OP_SKILL} OR ${OP_QUERY})
| stats
    count() as runs,
    count() if (session.user_email:"*") as identified_runs
| limit 1`,
} as const;
