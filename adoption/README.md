# Boost Adoption Dashboard

Story-first dashboard for **measuring our success**: how many people are
actually installing the Boost CLI, what they wrap it around, and how
much it gets used day to day.

Every widget is paired with the live gcQL query it ran (click **Show
query**) so the number is auditable at a glance.

The app has two client-side pages:

- `#/adoption` — product adoption, install, and usage metrics.
- `#/skills` — `boost skill`, `boost query`, and troubleshooting bug-report analytics.
  Includes a **Last 10 reported bugs** card grid fed by `recentBugReports` in `src/api/skillsQueries.ts` (individual `boost bug-report` spans, newest first).

JFROG DevOps trace views moved to [`observability-ui/`](../observability-ui/).

## What it shows

**Headline stat row**

1. **Unique Users** — distinct `user.email` from `terms_acceptance`
   spans. Every `boost init` emits one, so this counts every human who
   has actually installed Boost in the window.
2. **Conversations** — distinct `conversation.id` values. Approximates
   "how many agent conversations leaned on Boost" in the window.
3. **Commands Wrapped** — total `wrapped_command` spans (every
   passthrough tool invocation we handled). During the telemetry
   migration, queries also include historical `span.type=command` rows
   that carry wrapped-tool attributes.

**Trends**

4. **New Users per Day** — first `terms_acceptance` per `user.email`
   per day. Approximates fresh installs we acquired that day.
5. **Daily Activity** — wrapped external commands (bar) and distinct
   conversations (area, secondary axis) per day.

**Breakdowns**

6. **Top Wrapped Commands** — top 12 `cmd.name` values by run count.
   Tells us which integrations earn their keep.
7. **Boost Versions** — distinct users per `boost.version` recorded at
   terms acceptance. Shows how fast updates roll out.
8. **Operating Systems** — distinct users per `os.type`.
9. **Identity Source** — distribution of `user.email.source`
   (`git_global`, `env:EMAIL`, …). High git_global share means our
   identity collection is healthy.

## Why not `session.user_email`?

Boost emits two user-identifying tags. Their reliability differs by surface:

- `user.email` lives **only** on `terms_acceptance` spans, populated
  from the user's git config (see
  [`internal/tracing/user_email.go`](../internal/tracing/user_email.go))
  and shipped **in the clear**. Every install produces one. ✅
- `session.user_email` is the **masked** form,
  `<short_sha256(local)>@<domain>` (see `MaskEmail`). Historically it
  rode on command spans **only** when the agent host injected
  `BOOST_HOOK_META` (mostly Cursor), so it covered <5% of spans and was
  not safe for DAU on the main dashboard. ❌ for global adoption.

  As of [`internal/tracing/user_identity_span.go`](../internal/tracing/user_identity_span.go),
  Boost-native analytics surfaces — currently `boost skill` and
  `boost query` — also fill `session.user_email` from a local
  `git config user.email` fallback when hookmeta is absent, plus a
  `session.user_email.source` tag describing which fallback won. The
  Skills page (`#/skills`) uses this for distinct-user counts and
  per-domain breakdowns of those two surfaces. ✅ for skill / query.

All "unique users" widgets on the main adoption page still use
`user.email` from terms acceptance because the fallback is intentionally
narrow. Per-day activity widgets count the underlying signal directly
(commands, conversations) since we cannot yet attribute every span to a
user.

## Span type taxonomy

Adoption queries use three different signals:

- `terms_acceptance` counts installs and unique users.
- `wrapped_command` counts external tools Boost wrapped, filtered, or
  augmented. This is the source for "Commands Wrapped," activity, token
  savings, and top wrapped commands.
- `boost_command` counts Boost-native commands such as `init`, `update`,
  `report`, `query`, `read`, and hidden hook entrypoints. These are useful
  for product diagnostics but are intentionally excluded from wrapped-tool
  volume.

Historical traces emitted `span.type=command` for both invocation roots and
wrapped tools. Dashboard queries keep a legacy fallback for old command rows
that include wrapped-tool attributes, but new telemetry should emit
`wrapped_command` or `boost_command`.

## Source of data

All numbers come from OTEL spans emitted by the `boost` binary
(`service.name:boost`) ingested into the Groundcover trace store. The
dashboard issues gcQL queries through Groundcover's MCP `query_traces`
tool — the only documented HTTP path that accepts a `gcsa_…` service-
account API key for trace data. See
[Groundcover API Examples](https://docs.groundcover.com/use-groundcover/remote-access-and-apis/api-examples)
for the underlying API, and the [gcQL reference](https://docs.groundcover.com/use-groundcover/querying-your-groundcover-data/groundcover-query-language/groundcover-query-language-gcql-reference)
for the query language each widget uses.

## Run it locally

```bash
cd adoption
cp .env.example .env
# paste your gcsa_ service-account key and backend id into .env
npm install
npm run dev
```

Open http://localhost:5181.

The Vite dev server proxies `/api/*` to
`https://mcp.groundcover.com` and injects the bearer token from
`VITE_GC_API_KEY` plus the `X-Backend-Id: $VITE_GC_BACKEND_ID` header,
so the API key never leaves your machine.

## Run it in production

A shared instance is always on at http://10.90.185.165:9090, served by
a systemd user unit that runs `vite preview` against the built `dist/`
assets (the preview server also proxies `/api/*` the same way the dev
server does, so the API key stays on the host).

See [`deploy/README.md`](./deploy/README.md) for the unit file, first-
time install steps, redeploy workflow, and troubleshooting. The unit
itself is committed at
[`deploy/adoption-dashboard.service`](./deploy/adoption-dashboard.service).

## Adding a widget

1. Add the gcQL query string to `src/api/queries.ts`.
2. Render it inside a `<Widget title="…" query={QUERIES.foo}>` in
   `src/App.tsx`. Pair the parsed rows with one of the existing
   visualisers:
   - `<StatCard>`  — single hero number
   - `<BarList>`   — top-N categorical breakdown
   - `<GrowthChart>` / `<ActivityChart>` — daily time-series

The `Widget` shell handles loading, errors, and the query-reveal toggle,
so new widgets stay minimal.

### gcQL conventions used here

- `service.name:boost` scopes every query to spans emitted by the Boost
  CLI.
- Per-day rollups use `| stats by (_time:1d) count() as …` and then
  `rename _bucket_timestamp as day` so consumers keep a stable `day`
  field name.
- gcQL has no `if(cond, a, b)` ternary; surface-style splits ("boost
  skill" vs "boost query" vs "boost bug-report") are built by unioning
  three filtered branches and stamping each one with `format 'label' as
  surface`.
- String tags can't be aggregated with `max()` — that aggregator is
  numeric-only in gcQL. Use `row_max(_time, field)` to pick the value
  on the most-recent row in a group when grouping flattens many rows
  into one (e.g. "latest boost.version per user").
