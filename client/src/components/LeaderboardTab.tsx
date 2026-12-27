import { useQuery } from "@tanstack/react-query";
import type { LeaderboardEntry } from "@krikbuzz/shared";
import { apiFetch } from "../lib/api";

interface LeaderboardTabProps {
  matchId: string;
  liveLeaderboard: LeaderboardEntry[] | null;
}

export function LeaderboardTab({ matchId, liveLeaderboard }: LeaderboardTabProps) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["leaderboard", matchId],
    queryFn: () =>
      apiFetch<{ leaderboard: LeaderboardEntry[] }>(
        `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
      ),
    refetchInterval: 10000,
  });

  const rows = liveLeaderboard ?? data?.leaderboard ?? [];

  if (isLoading && rows.length === 0) {
    return (
      <div className="h-32 rounded-xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
    );
  }

  if (error && rows.length === 0) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-center space-y-2">
        <p className="text-sm text-rose-700 dark:text-rose-300">
          {error instanceof Error ? error.message : "Failed to load leaderboard"}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        No scored predictions yet. Make a prediction before the next over begins!
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
      <table className="w-full text-left text-xs sm:text-sm">
        <thead className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
          <tr>
            <th className="px-3 py-2.5">Rank</th>
            <th className="px-3 py-2.5">Fan</th>
            <th className="px-3 py-2.5 text-right">Exact</th>
            <th className="px-3 py-2.5 text-right">Total</th>
            <th className="px-3 py-2.5 text-right">Points</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
          {rows.map((row) => (
            <tr key={row.userId}>
              <td className="px-3 py-2.5 font-bold">#{row.rank}</td>
              <td className="px-3 py-2.5 font-medium">{row.name}</td>
              <td className="px-3 py-2.5 text-right">{row.correct}</td>
              <td className="px-3 py-2.5 text-right">{row.total}</td>
              <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 dark:text-emerald-400">
                {row.points}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
