import type { BallDTO, MatchSummary } from "@krikbuzz/shared";

interface ScoreboardProps {
  match: MatchSummary;
  latestBall: BallDTO | null;
  recentBalls: BallDTO[];
}

function formatBallPill(ball: BallDTO): { label: string; cls: string } {
  if (ball.wicket) {
    return { label: "W", cls: "bg-rose-600 text-white" };
  }
  if (ball.extras.type === "wide") {
    return { label: `${ball.extras.runs > 1 ? ball.extras.runs : ""}Wd`, cls: "bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40" };
  }
  if (ball.extras.type === "noball") {
    return { label: `${ball.runsBat > 0 ? `${ball.runsBat}+` : ""}Nb`, cls: "bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40" };
  }
  if (ball.extras.type === "bye" || ball.extras.type === "legbye") {
    return { label: `${ball.extras.runs}${ball.extras.type === "bye" ? "B" : "Lb"}`, cls: "bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200" };
  }
  if (ball.runsBat === 6) {
    return { label: "6", cls: "bg-emerald-600 text-white" };
  }
  if (ball.runsBat === 4) {
    return { label: "4", cls: "bg-sky-600 text-white" };
  }
  return {
    label: String(ball.runsBat),
    cls: "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700",
  };
}

export function Scoreboard({ match, latestBall, recentBalls }: ScoreboardProps) {
  const sc = match.scorecard;
  const activeInningsNum = latestBall ? latestBall.innings : sc.currentInnings;
  const activeInnings =
    activeInningsNum === 2 && sc.innings2 ? sc.innings2 : sc.innings1;

  const runs = latestBall ? latestBall.scoreAfter.runs : activeInnings.runs;
  const wickets = latestBall ? latestBall.scoreAfter.wickets : activeInnings.wickets;
  const overs = latestBall ? latestBall.scoreAfter.overs : activeInnings.overs;
  const runRate = latestBall ? latestBall.scoreAfter.runRate : activeInnings.runRate;
  const target = latestBall ? latestBall.scoreAfter.target : sc.target;
  const requiredRate = latestBall ? latestBall.scoreAfter.requiredRate : sc.requiredRate;

  const currentOverBalls = recentBalls
    .filter(
      (b) =>
        b.cycle === (latestBall?.cycle ?? sc.cycle) &&
        b.innings === activeInningsNum &&
        b.over === (latestBall?.over ?? Math.floor(activeInnings.legalBalls / 6) + 1),
    )
    .slice()
    .sort((a, b) => a.seq - b.seq);

  return (
    <section
      aria-label="Live scoreboard"
      className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 shadow-sm"
    >
      <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <span>{activeInnings.battingTeam}</span>
              <span className="text-slate-400">•</span>
              <span>Innings {activeInningsNum}</span>
              <span className="text-slate-400">•</span>
              <span>Cycle #{latestBall?.cycle ?? sc.cycle}</span>
            </div>
            <div className="flex items-baseline gap-2.5 mt-0.5">
              <span className="text-2xl sm:text-3xl font-black tabular-nums text-slate-900 dark:text-white">
                {runs}/{wickets}
              </span>
              <span className="text-sm sm:text-base font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                ({overs} ov)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs sm:text-sm tabular-nums">
            <div>
              <span className="text-slate-500 dark:text-slate-400">CRR </span>
              <span className="font-bold text-slate-900 dark:text-white">{runRate.toFixed(2)}</span>
            </div>
            {target !== null && (
              <>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Target </span>
                  <span className="font-bold text-slate-900 dark:text-white">{target}</span>
                </div>
                {requiredRate !== null && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">RRR </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {requiredRate.toFixed(2)}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="text-slate-900 dark:text-white">
                {latestBall?.striker ?? activeInnings.striker}*
              </strong>{" "}
              &amp; {latestBall?.nonStriker ?? activeInnings.nonStriker}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              Bowler:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {latestBall?.bowler ?? activeInnings.currentBowler}
              </strong>
            </span>
          </div>

          {currentOverBalls.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto" aria-label="Current over deliveries">
              {currentOverBalls.map((b) => {
                const pill = formatBallPill(b);
                return (
                  <span
                    key={b.seq}
                    className={`inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${pill.cls}`}
                  >
                    {pill.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {sc.result && (
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1 rounded-md">
            {sc.result}
          </div>
        )}
      </div>
    </section>
  );
}
