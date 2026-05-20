// Groundcover query client (replaces the old Coralogix DataPrime client).
//
// We talk to Groundcover's MCP endpoint (`/api/mcp`) and call the
// `query_traces` tool, which accepts a gcQL pipeline (groundcover Query
// Language) and returns aggregated rows. MCP is the only documented path
// that accepts a Service Account API key (`gcsa_…`) for trace queries
// today — the legacy ClickHouse endpoint at `ds.groundcover.com` needs a
// separate Datasource API key.
//
// Authentication and routing are handled by the Vite proxy (see
// `vite.config.ts`): the proxy forwards `/api/mcp` to
// `https://mcp.groundcover.com/api/mcp` and injects `Authorization: Bearer
// <VITE_GC_API_KEY>` and `X-Backend-Id: <VITE_GC_BACKEND_ID>` so the
// key never reaches the browser.

export interface QueryParams {
  /** gcQL pipeline. Must start with a filter or `*` and end with `| limit N`. */
  query: string;
  /** RFC3339 start of the query window. */
  startDate: string;
  /** RFC3339 end of the query window. */
  endDate: string;
}

export type AdoptionRange = "7d" | "30d" | "90d";

// "all" is a synthetic range used for queries that should not be
// constrained by the user's active window — primarily domain / repo
// discovery, where a company that installed Boost six months ago is
// still a customer today regardless of whether they showed up in the
// last 7 days. Groundcover only stores trace history for so long
// (~365d on our retention plan, less when we just migrated from
// Coralogix), so this is the widest window we can ask for in practice.
export type DiscoveryRange = AdoptionRange | "all";

interface MCPTextContent {
  type: "text";
  text: string;
}

interface MCPToolResult {
  content?: MCPTextContent[];
  isError?: boolean;
}

interface MCPRPCEnvelope {
  jsonrpc: "2.0";
  id: number | string;
  result?: MCPToolResult;
  error?: { code?: number; message?: string };
}

const QUERY_RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_QUERY_ATTEMPTS = 4;

let nextRequestId = 1;

/**
 * Execute a gcQL pipeline against Groundcover traces and return the
 * aggregated rows as plain JSON objects. The shape matches what the
 * components consume (`Record<string, unknown>[]`), so individual widgets
 * keep their existing post-processing logic.
 */
export async function queryGroundcover<T = Record<string, unknown>>(
  params: QueryParams,
): Promise<T[]> {
  const body = JSON.stringify(buildMCPBody(params));
  let res: Response | null = null;
  for (let attempt = 1; attempt <= MAX_QUERY_ATTEMPTS; attempt += 1) {
    res = await fetch("/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body,
    });
    if (
      res.ok ||
      !QUERY_RETRYABLE_STATUS.has(res.status) ||
      attempt === MAX_QUERY_ATTEMPTS
    ) {
      break;
    }
    const backoffMs = Math.min(8000, 250 * 2 ** (attempt - 1));
    await sleep(backoffMs);
  }

  if (!res || !res.ok) {
    const text = res ? await res.text() : "No response";
    throw new Error(`Groundcover ${res?.status ?? 0}: ${text.slice(0, 500)}`);
  }

  const text = await res.text();
  const envelope = parseSSEEnvelope(text);
  if (envelope.error) {
    throw new Error(
      `Groundcover MCP error ${envelope.error.code ?? ""}: ${envelope.error.message ?? "(no message)"}`,
    );
  }
  const result = envelope.result;
  if (!result) throw new Error("Groundcover MCP response missing result");
  if (result.isError) {
    const msg = result.content?.find((c) => c.type === "text")?.text ?? "(no message)";
    throw new Error(`Groundcover gcQL error: ${msg.slice(0, 500)}`);
  }

  // The tool returns its rows as the first text-content block: a JSON
  // array literal, one object per row. Any subsequent text blocks are
  // truncation / informational notes that we discard.
  const firstText = result.content?.find((c) => c.type === "text")?.text;
  if (!firstText) return [];
  const trimmed = firstText.trim();
  if (trimmed === "" || trimmed === "[]") return [];
  let rows: unknown;
  try {
    rows = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(
      `Groundcover response was not JSON: ${(err as Error).message}: ${trimmed.slice(0, 200)}`,
    );
  }
  if (!Array.isArray(rows)) {
    throw new Error("Groundcover response was not a JSON array of rows");
  }
  return rows as T[];
}

function buildMCPBody(params: QueryParams) {
  return {
    jsonrpc: "2.0",
    id: nextRequestId++,
    method: "tools/call",
    params: {
      name: "query_traces",
      arguments: {
        query: params.query,
        start: params.startDate,
        end: params.endDate,
      },
    },
  };
}

// MCP responses are server-sent events: one or more `event: ...` /
// `data: <json>` line pairs separated by blank lines. We accept either
// the event-stream form or a raw JSON body and pick the last `data:` line
// that successfully parses as JSON-RPC. For `tools/call` there is only
// ever one result line, so picking the last one is safe.
function parseSSEEnvelope(text: string): MCPRPCEnvelope {
  let lastError: Error | null = null;
  let parsed: MCPRPCEnvelope | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^data:\s*(.+)$/.exec(line);
    if (!m) continue;
    try {
      parsed = JSON.parse(m[1]) as MCPRPCEnvelope;
    } catch (err) {
      lastError = err as Error;
    }
  }
  if (parsed) return parsed;
  // Fall back to parsing the body as a single JSON object — covers
  // non-SSE deployments and our test harness.
  try {
    return JSON.parse(text) as MCPRPCEnvelope;
  } catch (err) {
    const cause = lastError ?? (err as Error);
    throw new Error(`Groundcover MCP: could not parse response: ${cause.message}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// "all" maps to the longest window we can usefully ask Groundcover for
// (365d). Anything older is gone with the post-Coralogix retention
// reset; widening past this just makes the request slower without
// adding rows.
const DISCOVERY_MAX_MS = 365 * 86_400_000;

export function timeRange(range: DiscoveryRange) {
  const now = new Date();
  const ms = {
    "7d": 604_800_000,
    "30d": 2_592_000_000,
    "90d": 7_776_000_000,
    all: DISCOVERY_MAX_MS,
  }[range];
  return {
    startDate: new Date(now.getTime() - ms).toISOString(),
    endDate: now.toISOString(),
  };
}
