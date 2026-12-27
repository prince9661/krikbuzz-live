import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { MatchSummary } from "@krikbuzz/shared";
import { apiFetch } from "../lib/api";
import { useMatchStream } from "../hooks/useMatchStream";
import { Navbar } from "../components/Navbar";
import { Scoreboard } from "../components/Scoreboard";
import { BallFeed } from "../components/BallFeed";
import { AdminControls } from "../components/AdminControls";
import { PredictTab } from "../components/PredictTab";
import { LeaderboardTab } from "../components/LeaderboardTab";
import { ChatTab } from "../components/ChatTab";

type TabId = "feed" | "predict" | "leaderboard" | "chat" | "ask";

export function MatchPage() {
  const { id = "demo" } = useParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState<TabId>("feed");

  const {
    data: matchesData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["matches"],
    queryFn: () => apiFetch<{ matches: MatchSummary[] }>("/api/matches"),
    refetchInterval: 10000,
  });

  const match = matchesData?.matches.find((m) => m.id === id) ?? null;
  const stream = useMatchStream(id);
  const latestBall = stream.balls[0] ?? null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Navbar connectionStatus={stream.connectionStatus} viewers={stream.viewers} />

      {/* Polite live region for wickets, boundaries, and over summaries */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {stream.announcement}
      </div>

      {isLoading && !match && (
        <main className="max-w-5xl mx-auto px-3 sm:px-4 py-8">
          <div className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
        </main>
      )}

      {error && !match && (
        <main className="max-w-5xl mx-auto px-3 sm:px-4 py-8">
          <div className="rounded-2xl border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-6 text-center space-y-3">
            <p className="text-sm text-rose-700 dark:text-rose-300">
              {error instanceof Error ? error.message : "Failed to load match"}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 text-white"
            >
              Retry
            </button>
          </div>
        </main>
      )}

      {!isLoading && !error && !match && (
        <main className="max-w-5xl mx-auto px-3 sm:px-4 py-8 text-center space-y-3">
          <p className="text-base font-semibold">Match &ldquo;{id}&rdquo; not found.</p>
          <Link to="/" className="text-sm text-emerald-600 dark:text-emerald-400 underline">
            Back to matches
          </Link>
        </main>
      )}

      {match && (
        <>
          <Scoreboard match={match} latestBall={latestBall} recentBalls={stream.balls} />

          <main className="max-w-5xl mx-auto px-3 sm:px-4 py-4 space-y-4">
            <AdminControls matchId={id} onActionDone={() => void refetch()} />

            {stream.inningsSummary && (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-1.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Innings {stream.inningsSummary.innings} Summary
                </h2>
                <p className="text-sm font-medium">{stream.inningsSummary.summary}</p>
                <ul className="list-disc list-inside text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                  {stream.inningsSummary.highlights.map((h, idx) => (
                    <li key={idx}>{h}</li>
                  ))}
                </ul>
              </div>
            )}

            <div
              role="tablist"
              aria-label="Match centre sections"
              className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-1"
            >
              {(
                [
                  { id: "feed", label: "Live Feed" },
                  { id: "predict", label: "Predict" },
                  { id: "leaderboard", label: "Leaderboard" },
                  { id: "chat", label: "Chat" },
                  { id: "ask", label: "Ask AI" },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                      selected
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab === "feed" && (
              <BallFeed
                balls={stream.balls}
                loading={isLoading}
                error={error instanceof Error ? error.message : null}
                onRetry={() => void stream.resyncNow()}
              />
            )}

            {activeTab === "predict" && <PredictTab match={match} />}

            {activeTab === "leaderboard" && (
              <LeaderboardTab matchId={id} liveLeaderboard={stream.leaderboardUpdate} />
            )}

            {activeTab === "chat" && (
              <ChatTab matchId={id} incomingMessage={stream.lastChatMsg} />
            )}

            {activeTab === "ask" && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Ask AI is coming in the next step.
              </div>
            )}
          </main>
        </>
      )}
    </div>
  );
}
