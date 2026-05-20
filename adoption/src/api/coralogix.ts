// Coralogix DataPrime client (optional, opt-in from the UI).
//
// We keep talking to Groundcover for new-binary spans, but a long tail
// of pre-migration Boost installs still ship to Coralogix. This client
// lets the dashboard pull that long-tail data on demand — the user
// toggles `Load Coralogix` in the header and we merge results into the
// existing widgets. Default-off because the long-tail volume can trip
// Coralogix's per-key 429s if we always-on it.
//
// Authentication / routing: the Vite proxy (see `vite.config.ts`)
// forwards `/api/cx/*` to `https://ng-api-http.us1.coralogix.com/*`
// and injects `Authorization: Bearer <VITE_CX_TOKEN>` so the cxup_
// key never lands in the bundle.

export interface CXQueryParams {
  /** DataPrime pipeline. Must start with `source spans` and project the
   * fields the consumer expects (groupby … aggregate … as alias). */
  query: string;
  /** RFC3339 start of the query window. */
  startDate: string;
  /** RFC3339 end of the query window. */
  endDate: string;
  /** Hard cap on returned rows. Coralogix enforces this server-side. */
  limit?: number;
  /**
   * Coralogix storage tier. Default `frontend` (warm OpenSearch tier
   * — fast, capped at PT192H per query). Set to `archive` for wider
   * windows; archive reads from the object-store cold tier and has
   * no 192h cap but is noticeably slower (seconds vs sub-second).
   * The wrapper auto-promotes to `archive` when the requested window
   * exceeds 192h, so callers usually don't need to set this directly.
   */
  tier?: "frontend" | "archive";
}

// Coralogix's OpenSearch-backed DataPrime caps a single query at
// PT192H (8 days). Sending a wider window doesn't error — it silently
// clips the *end* of the range to start+192h, which means a 30d ask
// returns the OLDEST 8 days and hides the most recent active users.
// We pre-clamp every query to the last 8 days anchored on `endDate`
// instead, so when the user asks for "all" they get the freshest
// 8-day slice (which is the slice that actually answers "who's still
// shipping to Coralogix today").
const COX_MAX_WINDOW_MS = 192 * 3_600_000;

const QUERY_RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_QUERY_ATTEMPTS = 3;

/**
 * Execute a DataPrime pipeline against Coralogix and return the
 * aggregated rows. Coralogix replies with newline-delimited JSON:
 *   { "queryId": { ... } }
 *   { "result": { "results": [{ ..., "userData": "<JSON string>" }] } }
 *   { "statistics": { ... } }
 * We pull the `result` envelope, JSON-parse each row's `userData`,
 * and hand that array back to the consumer in the same shape the
 * Groundcover client uses, so widgets can merge without caring which
 * backend produced a row.
 */
export async function queryCoralogix<T = Record<string, unknown>>(
  params: CXQueryParams,
): Promise<T[]> {
  const startMs = Date.parse(params.startDate);
  const endMs = Date.parse(params.endDate);
  const widerThanWarmCap =
    !Number.isNaN(startMs) &&
    !Number.isNaN(endMs) &&
    endMs - startMs > COX_MAX_WINDOW_MS;

  // Auto-promote wide windows to the archive tier so we can recover
  // pre-warm-cap history (e.g. installs from before the Coralogix→
  // Groundcover migration). Honour an explicit caller choice if set.
  const tier = params.tier ?? (widerThanWarmCap ? "archive" : "frontend");

  const { startDate, endDate } =
    tier === "archive"
      ? { startDate: params.startDate, endDate: params.endDate }
      : clampToCoralogixMaxWindow(params.startDate, params.endDate);

  const body = JSON.stringify({
    query: params.query,
    metadata: {
      startDate,
      endDate,
      defaultSource: "spans",
      syntax: "QUERY_SYNTAX_DATAPRIME",
      limit: params.limit ?? 5000,
      // Coralogix accepts either TIER_FRONTEND (warm/OpenSearch) or
      // TIER_ARCHIVE (cold/object-store). Sending the explicit value
      // means warm queries don't get accidentally routed through
      // archive on infra defaults flipping.
      tier: tier === "archive" ? "TIER_ARCHIVE" : "TIER_FRONTEND",
    },
  });

  let res: Response | null = null;
  for (let attempt = 1; attempt <= MAX_QUERY_ATTEMPTS; attempt += 1) {
    res = await fetch("/api/cx/api/v1/dataprime/query", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body,
    });
    if (
      res.ok ||
      !QUERY_RETRYABLE_STATUS.has(res.status) ||
      attempt === MAX_QUERY_ATTEMPTS
    ) {
      break;
    }
    // Coralogix's per-team rate limit is generous on 429 but quick to
    // recover; double the backoff each retry.
    const backoffMs = Math.min(10_000, 500 * 2 ** (attempt - 1));
    await sleep(backoffMs);
  }

  if (!res || !res.ok) {
    const text = res ? await res.text() : "No response";
    throw new Error(`Coralogix ${res?.status ?? 0}: ${text.slice(0, 500)}`);
  }

  const text = await res.text();
  const rows: T[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    let envelope: unknown;
    try {
      envelope = JSON.parse(line);
    } catch {
      continue;
    }
    if (!envelope || typeof envelope !== "object") continue;
    const result = (envelope as { result?: { results?: Array<{ userData?: string }> } })
      .result;
    if (!result?.results) continue;
    for (const r of result.results) {
      if (!r.userData) continue;
      try {
        rows.push(JSON.parse(r.userData) as T);
      } catch {
        // skip malformed rows
      }
    }
  }
  return rows;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Anchor the query on `endDate` and walk `startDate` forward so the
 * resulting window is at most COX_MAX_WINDOW_MS wide. Surfaces the
 * most-recent slice, which is the one that answers "who's still
 * shipping to Coralogix right now".
 */
function clampToCoralogixMaxWindow(
  startISO: string,
  endISO: string,
): { startDate: string; endDate: string } {
  const startMs = Date.parse(startISO);
  const endMs = Date.parse(endISO);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { startDate: startISO, endDate: endISO };
  }
  if (endMs - startMs <= COX_MAX_WINDOW_MS) {
    return { startDate: startISO, endDate: endISO };
  }
  return {
    startDate: new Date(endMs - COX_MAX_WINDOW_MS).toISOString(),
    endDate: endISO,
  };
}

/** Exposed so the UI can flag widgets when the requested range got clipped. */
export const CORALOGIX_MAX_WINDOW_HOURS = COX_MAX_WINDOW_MS / 3_600_000;
