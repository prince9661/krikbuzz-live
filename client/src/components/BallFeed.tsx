import type { BallDTO } from "@krikbuzz/shared";

interface BallFeedProps {
  balls: BallDTO[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function ballBadge(ball: BallDTO): { text: string; cls: string } {
  if (ball.wicket) return { text: "W", cls: "bg-rose-600 text-white" };
  if (ball.extras.type === "wide") return { text: "Wd", cls: "bg-amber-500 text-slate-950" };
  if (ball.extras.type === "noball") return { text: "Nb", cls: "bg-amber-500 text-slate-950" };
  if (ball.extras.type === "bye" || ball.extras.type === "legbye") {
    return {
      text: `${ball.extras.runs}${ball.extras.type === "bye" ? "B" : "Lb"}`,
      cls: "bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white",
    };
  }
  if (ball.runsBat === 6) return { text: "6", cls: "bg-emerald-600 text-white" };
  if (ball.runsBat === 4) return { text: "4", cls: "bg-sky-600 text-white" };
  return {
    text: String(ball.runsBat),
    cls: "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200",
  };
}

export function BallFeed({ balls, loading, error, onRetry }: BallFeedProps) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading ball feed">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (error && balls.length === 0) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-center space-y-2">
        <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        Waiting for the first delivery...
      </div>
    );
  }

  return (
    <ul className="space-y-2.5" aria-label="Ball by ball commentary">
      {balls.map((ball) => {
        const badge = ballBadge(ball);
        return (
          <li
            key={ball.seq}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-start gap-3"
          >
            <div className="flex flex-col items-center gap-1 shrink-0 w-11">
              <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                {ball.over}.{ball.ballInOver}
              </span>
              <span
                className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-extrabold tabular-nums ${badge.cls}`}
              >
                {badge.text}
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                  {ball.bowler} to {ball.striker}
                </span>
                <span className="tabular-nums shrink-0">
                  {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}
                </span>
              </div>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {ball.commentary}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
