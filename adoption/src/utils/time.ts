/**
 * Normalize whatever timestamp shape the query layer returns into a
 * millisecond-precision ISO 8601 string suitable for Recharts axes.
 *
 * gcQL returns bucket and aggregate timestamps as ISO 8601 strings
 * (e.g. `"2026-05-13T00:00:00Z"`); raw values may also arrive as
 * numbers (epoch milliseconds, microseconds, or nanoseconds) depending
 * on how the underlying aggregator surfaces them. We accept any of
 * those forms and return a uniform ISO string so widgets don't have to
 * branch.
 */
export function toBucketISODate(value: unknown): string {
  if (typeof value === "string") {
    if (value === "") return "";
    // Pass through values that are already ISO 8601 timestamps.
    if (/\d{4}-\d{2}-\d{2}T/.test(value)) {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
    }
    const asNum = Number(value);
    return Number.isFinite(asNum) ? toISOFromNumeric(asNum) : "";
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return toISOFromNumeric(value);
  }
  return "";
}

function toISOFromNumeric(n: number): string {
  // Heuristic: epoch seconds < ~10^12, millis < ~10^15, micros < ~10^18,
  // nanos otherwise. This lets the same helper consume any of the
  // surfaces the trace store may use without breaking on huge ints.
  let ms: number;
  if (n < 1e12) ms = n * 1000;
  else if (n < 1e15) ms = n;
  else if (n < 1e18) ms = n / 1000;
  else ms = n / 1_000_000;
  return new Date(ms).toISOString();
}
