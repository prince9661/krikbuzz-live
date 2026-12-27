import { useState } from "react";
import { Play, Pause, SkipForward, RotateCcw } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";

interface AdminControlsProps {
  matchId: string;
  onActionDone?: () => void;
}

export function AdminControls({ matchId, onActionDone }: AdminControlsProps) {
  const { user, token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (user?.role !== "admin" || !token) return null;

  const trigger = async (action: "step" | "start" | "pause" | "reset") => {
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
        method: "POST",
        token,
        body: JSON.stringify({ action }),
      });
      setMsg(`Action "${action}" executed`);
      onActionDone?.();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
        Admin Simulator Controls
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void trigger("step")}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50"
        >
          <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          Step
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void trigger("start")}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          Start
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void trigger("pause")}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white disabled:opacity-50"
        >
          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          Pause
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void trigger("reset")}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>
      {msg && <span className="text-xs text-amber-800 dark:text-amber-300 w-full">{msg}</span>}
    </div>
  );
}
