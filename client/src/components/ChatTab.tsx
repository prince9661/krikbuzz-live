import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import type { ChatMessageDTO } from "@krikbuzz/shared";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";

interface ChatTabProps {
  matchId: string;
  incomingMessage: ChatMessageDTO | null;
}

export function ChatTab({ matchId, incomingMessage }: ChatTabProps) {
  const { user, token } = useAuth();
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<ChatMessageDTO[]>([]);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["chat", matchId],
    queryFn: () =>
      apiFetch<{ messages: ChatMessageDTO[] }>(
        `/api/matches/${encodeURIComponent(matchId)}/chat`,
      ),
  });

  useEffect(() => {
    if (data?.messages) {
      setMessages(data.messages);
    }
  }, [data]);

  useEffect(() => {
    if (!incomingMessage) return;
    setMessages((prev) => {
      if (prev.some((m) => m.id === incomingMessage.id)) return prev;
      return [...prev, incomingMessage].slice(-100);
    });
  }, [incomingMessage]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !text.trim()) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ message: ChatMessageDTO }>(
        `/api/matches/${encodeURIComponent(matchId)}/chat`,
        {
          method: "POST",
          token,
          body: JSON.stringify({ text: text.trim() }),
        },
      );
      setText("");
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 max-h-96 overflow-y-auto space-y-2.5">
        {isLoading && messages.length === 0 && (
          <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
        )}

        {error && messages.length === 0 && (
          <div className="text-center space-y-2 py-4">
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {error instanceof Error ? error.message : "Failed to load chat"}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-3 py-1 rounded bg-rose-600 text-white text-xs font-semibold"
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !error && messages.length === 0 && (
          <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
            No messages yet. Start the match banter!
          </p>
        )}

        {messages.map((m) => (
          <div key={m.id} className="text-sm leading-snug">
            <span className="font-bold text-emerald-700 dark:text-emerald-400 mr-1.5">
              {m.name}:
            </span>
            <span className="text-slate-800 dark:text-slate-100 break-words">{m.text}</span>
          </div>
        ))}
      </div>

      {user ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="chat-input"
              type="text"
              maxLength={280}
              placeholder="Cheer your team (max 280 chars)..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span role="alert" className="text-rose-600 dark:text-rose-400">
              {errorMsg ?? ""}
            </span>
            <span className="tabular-nums">{text.length}/280</span>
          </div>
        </form>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-center text-xs text-slate-600 dark:text-slate-300">
          <Link to="/login" className="text-emerald-600 dark:text-emerald-400 font-semibold underline">
            Sign in
          </Link>{" "}
          to join the live match chat.
        </div>
      )}
    </div>
  );
}
