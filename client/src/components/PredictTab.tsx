import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { MatchSummary, PredictionBucket, PredictionDTO } from "@krikbuzz/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";

interface PredictTabProps {
  match: MatchSummary;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: "0-5", label: "0 – 5 runs", hint: "Tight over" },
  { value: "6-10", label: "6 – 10 runs", hint: "Balanced over" },
  { value: "11+", label: "11+ runs", hint: "Big over" },
];

export function PredictTab({ match }: PredictTabProps) {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();
  const sc = match.scorecard;

  const currentInn = sc.currentInnings;
  const innState = currentInn === 2 && sc.innings2 ? sc.innings2 : sc.innings1;
  const currentOver = Math.floor(innState.legalBalls / 6) + 1;

  // Next open over (handles final over of innings 2 -> innings 1 over 1)
  const defaultInnings: 1 | 2 =
    sc.status === "completed" || (currentInn === 2 && currentOver >= 20)
      ? 1
      : currentInn === 1 && currentOver >= 20
        ? 2
        : currentInn;
  const defaultOver =
    defaultInnings !== currentInn || sc.status === "completed"
      ? 1
      : Math.min(20, currentOver + 1);

  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: myPredictions } = useQuery({
    queryKey: ["my-predictions", match.id],
    queryFn: () =>
      apiFetch<{ predictions: PredictionDTO[] }>(
        `/api/matches/${encodeURIComponent(match.id)}/predictions/me`,
        { token },
      ),
    enabled: Boolean(token),
  });

  const submitPrediction = async (bucket: PredictionBucket) => {
    if (!token) return;
    setSelectedBucket(bucket);
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/matches/${encodeURIComponent(match.id)}/predictions`, {
        method: "POST",
        token,
        body: JSON.stringify({
          innings: defaultInnings,
          over: defaultOver,
          bucket,
        }),
      });
      setFeedback({
        type: "ok",
        text: `Locked in "${bucket}" for Innings ${defaultInnings}, Over ${defaultOver}!`,
      });
      await queryClient.invalidateQueries({ queryKey: ["my-predictions", match.id] });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not submit prediction",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
        <h2 className="text-base font-bold">Predict the Next Over</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Score 10 pts for an exact bucket match and 3 pts for an adjacent bucket.
        </p>
        <Link
          to="/login"
          className="inline-block px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
        >
          Sign in to predict
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">
              Predict Innings {defaultInnings}, Over {defaultOver}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Locks as soon as the first ball of Over {defaultOver} is bowled.
            </p>
          </div>
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            10 pts / 3 pts
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {BUCKETS.map((b) => (
            <button
              key={b.value}
              type="button"
              disabled={submitting}
              onClick={() => void submitPrediction(b.value)}
              className={`rounded-xl border p-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50 ${
                selectedBucket === b.value
                  ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40"
                  : "border-slate-200 dark:border-slate-700 hover:border-emerald-500"
              }`}
            >
              <div className="font-bold text-sm">{b.label}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{b.hint}</div>
            </button>
          ))}
        </div>

        {feedback && (
          <p
            role={feedback.type === "err" ? "alert" : "status"}
            className={`text-xs font-medium ${
              feedback.type === "ok"
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {myPredictions && myPredictions.predictions.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Your Recent Predictions
          </h3>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {myPredictions.predictions.slice(0, 8).map((p) => (
              <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                <span>
                  Cycle #{p.cycle} • Inn {p.innings} Over {p.over} —{" "}
                  <strong>{p.bucket}</strong>
                </span>
                <span className="font-bold tabular-nums">
                  {p.points !== null ? `${p.points} pts` : "Pending"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
