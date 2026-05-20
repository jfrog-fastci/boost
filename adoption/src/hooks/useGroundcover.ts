import { useQuery } from "@tanstack/react-query";
import {
  queryGroundcover,
  timeRange,
  type DiscoveryRange,
} from "../api/groundcover";

export function useGroundcoverQuery<T = Record<string, unknown>>(
  key: string,
  query: string,
  range: DiscoveryRange,
  opts?: { enabled?: boolean; refetchInterval?: number },
) {
  const { startDate, endDate } = timeRange(range);

  return useQuery<T[]>({
    queryKey: [key, range, query],
    queryFn: () =>
      queryGroundcover<T>({
        query,
        startDate,
        endDate,
      }),
    enabled: opts?.enabled ?? true,
    refetchInterval: opts?.refetchInterval ?? 300_000,
    staleTime: 120_000,
    retry: 1,
  });
}
