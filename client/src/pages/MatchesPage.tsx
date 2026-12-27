import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { MatchSummary } from "@krikbuzz/shared";
import { apiFetch } from "../lib/api";
import { Navbar } from "../components/Navbar";

export function MatchesPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["matches"],
    queryFn: () => apiFetch<{ matches: MatchSummary[] }>("/api/matches"),
    refetchInterval: 5000,
  });

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar />
      <main className="max-w-5xl mx-auto px-3 sm:px-4 py-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Live Matches</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Real-time T20 ball-by-ball commentary, predictions &amp; AI insights
            </p>
          </div>
        </div>

        {isLoading && (
          <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
            <div className="h-36 rounded-2xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-5 text-center space-y-3">
            <p className="text-sm text-rose-700 dark:text-rose-300">
              {error instanceof Error ? error.message : "Failed to load matches"}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !error && data && data.matches.length === 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No matches scheduled right now.
          </div>
        )}

        {data && data.matches.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {data.matches.map((m) => {
              const sc = m.scorecard;
              const inn = sc.currentInnings === 2 && sc.innings2 ? sc.innings2 : sc.innings1;
              return (
                <Link
                  key={m.id}
                  to={`/matches/${m.id}`}
                  className="block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-emerald-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      {m.status}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Cycle #{m.cycle}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold tracking-tight mb-2">{m.title}</h2>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {inn.battingTeam}
                    </span>
                    <span className="font-extrabold text-lg tabular-nums">
                      {inn.runs}/{inn.wickets}{" "}
                      <span className="text-xs font-normal text-slate-500">({inn.overs} ov)</span>
                    </span>
                  </div>
                  {sc.target !== null && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      Target: {sc.target}
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
