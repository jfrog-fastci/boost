import { useQuery } from "@tanstack/react-query";
import {
  queryCoralogix,
  type CXQueryParams,
} from "../api/coralogix";
import { timeRange, type DiscoveryRange } from "../api/groundcover";

interface Opts {
  enabled?: boolean;
  staleTimeMs?: number;
  limit?: number;
}

/**
 * Run a Coralogix DataPrime query through react-query. Behaviour mirrors
 * `useGroundcoverQuery`, with one important difference: we default to
 * `enabled: false` and crank `staleTime` way up because every call costs
 * Coralogix rate-limit budget and the user only flips this on temporarily
 * while the long-tail of old binaries finishes migrating.
 */
export function useCoralogixQuery<T = Record<string, unknown>>(
  key: string,
  query: string,
  range: DiscoveryRange,
  opts: Opts = {},
) {
  const { startDate, endDate } = timeRange(range);
  return useQuery<T[]>({
    queryKey: ["cx", key, range, query, opts.limit ?? 0],
    queryFn: () => {
      const params: CXQueryParams = { query, startDate, endDate };
      if (opts.limit !== undefined) params.limit = opts.limit;
      return queryCoralogix<T>(params);
    },
    enabled: opts.enabled ?? false,
    // 10-minute stale window — gentle on Coralogix and still feels live
    // for an adoption dashboard that the user is poking at, not staring at.
    staleTime: opts.staleTimeMs ?? 600_000,
    refetchOnWindowFocus: false,
    refetchInterval: false,
    retry: 0,
  });
}
