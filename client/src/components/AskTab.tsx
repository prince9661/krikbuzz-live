import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Send } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";

interface AskTabProps {
  matchId: string;
}

interface QaItem {
  id: number;
  question: string;
  answer: string;
}

const SUGGESTIONS = [
  "What is the current score?",
  "What is the run rate?",
  "Who is the top scorer?",
  "What happened in the last over?",
  "Who took the last wicket?",
];

export function AskTab({ matchId }: AskTabProps) {
  const { user, token } = useAuth();
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<QaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!token || !trimmed) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ answer: string }>(
        `/api/matches/${encodeURIComponent(matchId)}/ask`,
        {
          method: "POST",
          token,
          body: JSON.stringify({ question: trimmed }),
        },
      );
      setHistory((prev) => [
        ...prev,
        { id: Date.now(), question: trimmed, answer: res.answer },
      ]);
      setQuestion("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to get answer");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  if (!user) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-3">
        <h2 className="text-base font-bold">Ask the Match AI</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Ask verified questions about live scores, strike rates, wickets, and overs.
        </p>
        <Link
          to="/login"
          className="inline-block px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
        >
          Sign in to ask
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => void ask(s)}
            className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:border-emerald-500 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={300}
          placeholder="Ask about score, top scorer, run rate, last over..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Ask question"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>{loading ? "..." : "Ask"}</span>
        </button>
      </form>

      {errorMsg && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {errorMsg}
        </p>
      )}

      {history.length > 0 && (
        <div className="space-y-2.5">
          {history
            .slice()
            .reverse()
            .map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1.5"
              >
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Q: {item.question}
                </div>
                <div className="flex items-start gap-2 text-sm text-slate-900 dark:text-slate-100">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{item.answer}</span>
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
