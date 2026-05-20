// DataPrime queries that mirror the gcQL queries in `queries.ts`,
// run against Coralogix for the long-tail of pre-migration Boost
// installs that still ship there. They're only invoked when the user
// flips the `Load Coralogix` toggle in the header, so default load is
// untouched and we don't burn Coralogix's per-key rate limit.
//
// Key mapping notes:
//   - Groundcover service scope `service.name:boost` ↔ Coralogix
//     `$d.tags['cx.application.name'] == 'boost'`. The original
//     Coralogix shipper wrote the service name into `cx.application.name`
//     before we settled on OpenTelemetry semconv, and that's still
//     where the old binaries land.
//   - All other tags (`user.email`, `session.user_email`,
//     `vcs.repository.name`, …) keep the same names.
//   - DataPrime doesn't have `count() if (cond)` — we project a 0/1
//     flag via `choose … if(cond, 1, 0)` and then `sum(flag)` in the
//     aggregate stage.

export const CX_QUERIES = {
  // Distinct user.email values seen on terms_acceptance spans. The
  // consumer extracts the @domain client-side and merges with the
  // Groundcover install list.
  companyEmails: `source spans
| filter $d.tags['cx.application.name'] == 'boost'
| filter $d.tags['span.type'] == 'terms_acceptance' && $d.tags['user.email'] != null
| filter !($d.tags['user.email'] ~ '^gc-demo-dev-.*')
| choose $d.tags['user.email'] as email
| groupby email aggregate count() as c
| limit 5000`,

  // Per-user activity with the same native / wrapped / delegated / CI
  // / Agent split the Groundcover query exposes, so widgets can merge
  // rows by (masked) email without caring which backend produced them.
  // Stdout byte attrs aren't summed here because they arrive as tag
  // strings on the Coralogix side and DataPrime would need explicit
  // casts that aren't worth the complexity for the long-tail use case
  // — the Groundcover feed handles the token-saving math.
  commandsByDomain: `source spans
| filter $d.tags['cx.application.name'] == 'boost' && $d.tags['session.user_email'] != null
| choose $d.tags['session.user_email'] as user_email,
    if($d.tags['span.type'] == 'boost_command', 1, 0) as is_native,
    if($d.tags['span.type'] == 'wrapped_command', 1, 0) as is_wrapped,
    if($d.tags['span.type'] == 'delegated', 1, 0) as is_delegated,
    if($d.tags['workflow.name'] != null, 1, 0) as in_ci,
    if($d.tags['session.agent_type'] != null, 1, 0) as via_agent,
    $d.tags['conversation.id'] as conv,
    $m.timestamp as ts
| groupby user_email aggregate
    count() as total_spans,
    sum(is_native) as native_commands,
    sum(is_wrapped) as wrapped_commands,
    sum(is_delegated) as delegated_commands,
    sum(if(is_wrapped == 1 && in_ci == 1, 1, 0)) as ci_commands,
    sum(if(is_wrapped == 1 && via_agent == 1, 1, 0)) as agent_commands,
    approx_count_distinct(conv) as conversations,
    max(ts) as last_seen
| orderby wrapped_commands desc, native_commands desc, total_spans desc
| limit 5000`,

  // Per-(user, cmd) breakdown of delegated invocations from old Boost
  // binaries that still ship to Coralogix. This is the feed that
  // surfaces concrete unsupported-command examples like the @litt.security
  // 'nx' run the Groundcover-only view can't see yet.
  delegatedCommandsByDomain: `source spans
| filter $d.tags['cx.application.name'] == 'boost' && $d.tags['span.type'] == 'delegated' && $d.tags['session.user_email'] != null && $d.tags['cmd.name'] != null
| choose $d.tags['session.user_email'] as user_email,
    $d.tags['cmd.name'] as cmd,
    $m.timestamp as ts
| groupby user_email, cmd aggregate
    count() as runs,
    max(ts) as last_seen
| orderby runs desc
| limit 5000`,

  // Global ranking of delegated commands across the long-tail of
  // pre-migration Boost binaries still shipping to Coralogix.
  // Mirrors the Groundcover `unsupportedCommands` query.
  unsupportedCommands: `source spans
| filter $d.tags['cx.application.name'] == 'boost' && $d.tags['span.type'] == 'delegated' && $d.tags['cmd.name'] != null
| choose $d.tags['cmd.name'] as cmd,
    $d.tags['vcs.repository.name'] as repo,
    $d.tags['session.user_email'] as ue,
    $m.timestamp as ts
| groupby cmd aggregate
    count() as runs,
    approx_count_distinct(repo) as repos,
    approx_count_distinct(ue) as users,
    max(ts) as last_seen
| orderby runs desc
| limit 200`,

  // Per-(cmd, repo) breakdown of delegated invocations for the
  // per-command drill-down and heuristic per-company attribution.
  unsupportedByRepo: `source spans
| filter $d.tags['cx.application.name'] == 'boost' && $d.tags['span.type'] == 'delegated' && $d.tags['cmd.name'] != null && $d.tags['vcs.repository.name'] != null
| choose $d.tags['cmd.name'] as cmd,
    $d.tags['vcs.repository.name'] as repo,
    $m.timestamp as ts
| groupby cmd, repo aggregate
    count() as runs,
    max(ts) as last_seen
| orderby runs desc
| limit 5000`,

  // Sibling of `unsupportedByRepo` covering ALL command activity (not
  // just delegated) so the coverage widget can attribute spans to a
  // company via vcs.repository.name even when session.user_email is
  // absent. See the gcQL counterpart for the motivating example
  // (@litt.security boost report runs).
  commandsByRepoBreakdown: `source spans
| filter $d.tags['cx.application.name'] == 'boost' && $d.tags['vcs.repository.name'] != null
  && ($d.tags['span.type'] == 'wrapped_command'
      || $d.tags['span.type'] == 'boost_command'
      || $d.tags['span.type'] == 'delegated'
      || $d.tags['span.type'] == 'report_command'
      || ($d.tags['span.type'] == 'command' && ($d.tags['cmd.name'] != null || $d.tags['cmd.stdout_before_bytes'] != null)))
| choose $d.tags['vcs.repository.name'] as repo,
    $d.tags['span.type'] as type,
    $d.tags['cmd.name'] as cmd,
    $d.tags['span.name'] as op,
    $m.timestamp as ts
| groupby repo, type, cmd, op aggregate
    count() as runs,
    max(ts) as last_seen
| orderby runs desc
| limit 10000`,

  // Per-repository activity. Coralogix preserved `workflow.name` on
  // GitHub Actions runs from older Boost binaries, so this query gives
  // us the CI breakdown the Groundcover data is missing today.
  repoAdoption: `source spans
| filter $d.tags['cx.application.name'] == 'boost' && $d.tags['vcs.repository.name'] != null
| choose $d.tags['vcs.repository.name'] as repo,
    if($d.tags['span.type'] == 'wrapped_command', 1, 0) as is_wrapped,
    if($d.tags['workflow.name'] != null, 1, 0) as in_ci,
    $d.tags['conversation.id'] as conv,
    $d.tags['session.user_email'] as ue,
    $d.tags['workflow.name'] as wf,
    $m.timestamp as ts
| groupby repo aggregate
    count() as spans,
    sum(is_wrapped) as commands,
    sum(in_ci) as ci_spans,
    sum(if(is_wrapped == 1 && in_ci == 1, 1, 0)) as ci_commands,
    approx_count_distinct(conv) as conversations,
    approx_count_distinct(ue) as users,
    approx_count_distinct(wf) as workflows,
    max(ts) as last_seen
| orderby commands desc, spans desc
| limit 1000`,
} as const;
