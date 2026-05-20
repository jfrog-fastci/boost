# Adoption dashboard — production deploy

The adoption dashboard is served as a static Vite build behind a small
preview server that also proxies `/api/*` to Groundcover's MCP endpoint
(injecting the `VITE_GC_API_KEY` and `VITE_GC_BACKEND_ID` from `.env`
so the API key never reaches the browser).

The currently running instance lives on the shared dev host:

- URL: http://10.90.185.165:9090
- Host user: `yahavo`
- Working directory: `~/boost-git/boost-cli/adoption`
- systemd user unit:
  [`adoption-dashboard.service`](./adoption-dashboard.service)
  (installed at `~/.config/systemd/user/adoption-dashboard.service`)
- Runtime: Bun (`~/.bun/bin/bun --bun run vite preview ... --strictPort`). Bun is
  used instead of Node because system Node is 20.18 while Vite 8
  requires ≥ 20.19.

## Why `vite preview` and not a static file server?

The dashboard has no backend of its own — it talks directly to the
Groundcover MCP endpoint that exposes the `query_traces` gcQL tool. We
cannot ship the `gcsa_` service-account key into the browser, so
`vite.config.ts` registers a `preview.proxy` that forwards `/api/*` to
`https://mcp.groundcover.com` and stamps the `Authorization: Bearer
$VITE_GC_API_KEY` plus `X-Backend-Id: $VITE_GC_BACKEND_ID` headers
server-side. `preview` also serves the pre-built `dist/` assets, which
is what makes it a reasonable production target for a small internal
dashboard.

## First-time install on a host

```bash
# 1. clone + build
cd ~/boost-git/boost-cli/adoption
cp .env.example .env
# edit .env and paste a Groundcover service-account API key (gcsa_…)
# plus the backend id from the Admin panel
bun install          # or: bun install --registry=https://registry.npmjs.org
bun --bun run build

# 2. install the systemd user unit
mkdir -p ~/.config/systemd/user
cp deploy/adoption-dashboard.service ~/.config/systemd/user/

# 3. enable the user manager across reboots/logouts
sudo loginctl enable-linger "$USER"

# 4. start it
systemctl --user daemon-reload
systemctl --user enable --now adoption-dashboard.service
```

The service binds `0.0.0.0:9090`, so whatever IP the host exposes on
the network is the URL the dashboard will be reachable at. On the
current host that is `http://10.90.185.165:9090`.

## Redeploying after code changes

```bash
cd ~/boost-git/boost-cli/adoption
git pull
bun install                       # if deps changed
bun --bun run build
systemctl --user restart adoption-dashboard.service
```

`vite preview` serves `dist/` directly, so the restart is only needed
if you want to pick up a new build deterministically.

## Operating the service

```bash
systemctl --user status  adoption-dashboard.service
systemctl --user restart adoption-dashboard.service
systemctl --user stop    adoption-dashboard.service
journalctl --user -u adoption-dashboard.service -f
ss -tlnp | grep 9090      # confirm it is listening
```

## Configuration

All knobs come from `adoption/.env` (loaded by Vite at build + preview
time, same variables as local dev):

| Variable | Default | Purpose |
|---|---|---|
| `VITE_GC_API_KEY` | _required_ | Groundcover service-account API key (`gcsa_…`). Sent as `Authorization: Bearer …` by the preview proxy. |
| `VITE_GC_BACKEND_ID` | _required_ | Groundcover backend id. Sent as `X-Backend-Id: …` by the preview proxy. Find it in the Admin panel under Settings → Access → API Keys. |
| `VITE_GC_ENDPOINT` | `https://mcp.groundcover.com` | Groundcover MCP endpoint to proxy to. |

Remember to re-run `bun --bun run build` and restart the service after
changing `.env`, since Vite inlines these variables at build time.

## Troubleshooting

- **`SyntaxError: Unexpected token '.'` in `vite.js`** — the service
  is running Vite under Node instead of Bun. Make sure the unit uses
  `bun --bun run vite preview …`.
- **`bun install` fails with 401/403 from `entplus.jfrog.io` or
  `jfrogrepo24.jfrog.io`** — the JFrog npm proxy token (in `~/.npmrc`
  or embedded in `bun.lock`) is expired or points at a decommissioned
  registry. Fall back to
  `bun install --registry=https://registry.npmjs.org`.
- **Port 9090 already in use** — something else is bound. The service
  uses `--strictPort`, so it will fail instead of silently moving to
  another port. Check with `ss -tlnp 'sport = :9090'` and stop the
  offending process (the old `release-dashboard` service used to live
  here and has been removed).
- **Blank page / `401` from `/api/…`** — `VITE_GC_API_KEY` is missing
  or revoked in `adoption/.env`. Rebuild and restart after updating it.
- **All widgets show 0** — `VITE_GC_BACKEND_ID` is wrong or the
  backend has no Boost spans yet. Verify the backend id matches the
  one in the Groundcover Admin panel and that Boost CLI is pointed at
  the same Groundcover ingest endpoint.
