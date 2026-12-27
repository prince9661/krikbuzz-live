import { useEffect, useRef, useState, useCallback } from "react";
import type {
  BallDTO,
  ChatMessageDTO,
  LeaderboardEntry,
  ServerWsMessage,
} from "@krikbuzz/shared";
import { apiFetch, getWsUrl } from "../lib/api";

export type ConnectionStatus = "live" | "reconnecting" | "offline";

const MAX_FEED_BALLS = 120;

export function useMatchStream(matchId: string) {
  const [balls, setBalls] = useState<BallDTO[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(
    navigator.onLine ? "reconnecting" : "offline",
  );
  const [viewers, setViewers] = useState<number>(1);
  const [announcement, setAnnouncement] = useState<string>("");
  const [lastChatMsg, setLastChatMsg] = useState<ChatMessageDTO | null>(null);
  const [leaderboardUpdate, setLeaderboardUpdate] = useState<LeaderboardEntry[] | null>(null);
  const [inningsSummary, setInningsSummary] = useState<{
    innings: 1 | 2;
    summary: string;
    highlights: string[];
  } | null>(null);

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef<boolean>(false);

  const mergeBalls = useCallback((incoming: BallDTO[]) => {
    if (incoming.length === 0) return;

    const fresh: BallDTO[] = [];
    for (const b of incoming) {
      if (!seenSeqsRef.current.has(b.seq)) {
        seenSeqsRef.current.add(b.seq);
        fresh.push(b);
      }
      if (b.seq > lastSeqRef.current) {
        lastSeqRef.current = b.seq;
      }
    }
    if (fresh.length === 0) return;

    // Announce wickets, boundaries, and over summaries politely
    const latest = fresh[fresh.length - 1]!;
    if (latest.wicket) {
      setAnnouncement(
        `Wicket! ${latest.wicket.playerOut} out ${latest.wicket.type}. Score ${latest.scoreAfter.runs} for ${latest.scoreAfter.wickets}.`,
      );
    } else if (latest.runsBat === 6) {
      setAnnouncement(`Six runs by ${latest.striker}! Score ${latest.scoreAfter.runs} for ${latest.scoreAfter.wickets}.`);
    } else if (latest.runsBat === 4) {
      setAnnouncement(`Four runs by ${latest.striker}.`);
    } else if (latest.isLegal && latest.scoreAfter.legalBalls % 6 === 0) {
      setAnnouncement(
        `End of over ${latest.over}. Score ${latest.scoreAfter.runs} for ${latest.scoreAfter.wickets}.`,
      );
    }

    setBalls((prev) => {
      const map = new Map<number, BallDTO>();
      for (const b of prev) map.set(b.seq, b);
      for (const b of fresh) map.set(b.seq, b);
      const sorted = Array.from(map.values()).sort((a, b) => b.seq - a.seq);
      return sorted.slice(0, MAX_FEED_BALLS);
    });
  }, []);

  const backfillViaRest = useCallback(async () => {
    try {
      const res = await apiFetch<{ balls: BallDTO[] }>(
        `/api/matches/${encodeURIComponent(matchId)}/balls?since=${lastSeqRef.current}`,
      );
      mergeBalls(res.balls);
    } catch {
      // Will retry on next WS reconnect
    }
  }, [matchId, mergeBalls]);

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (!navigator.onLine) {
      setConnectionStatus("offline");
      return;
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      return;
    }

    setConnectionStatus("reconnecting");
    const ws = new WebSocket(getWsUrl(matchId, lastSeqRef.current));
    wsRef.current = ws;

    ws.onopen = () => {
      attemptRef.current = 0;
      setConnectionStatus("live");
    };

    ws.onmessage = (evt) => {
      let msg: ServerWsMessage;
      try {
        msg = JSON.parse(String(evt.data)) as ServerWsMessage;
      } catch {
        return;
      }

      if (msg.type === "ball") {
        const expectedNext = lastSeqRef.current + 1;
        if (lastSeqRef.current > 0 && msg.seq > expectedNext) {
          void backfillViaRest();
        }
        mergeBalls([msg]);
        return;
      }

      if (msg.type === "commentary") {
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === msg.ballSeq ? { ...b, commentary: msg.commentary } : b,
          ),
        );
        return;
      }

      if (msg.type === "presence") {
        setViewers(msg.viewers);
        return;
      }

      if (msg.type === "chat") {
        setLastChatMsg(msg.message);
        return;
      }

      if (msg.type === "leaderboard") {
        setLeaderboardUpdate(msg.leaderboard);
        return;
      }

      if (msg.type === "innings_summary") {
        setInningsSummary({
          innings: msg.innings,
          summary: msg.summary,
          highlights: msg.highlights,
        });
      }
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      if (!navigator.onLine) {
        setConnectionStatus("offline");
        return;
      }
      setConnectionStatus("reconnecting");
      const base = Math.min(15000, 500 * 2 ** attemptRef.current);
      const jitter = 0.75 + Math.random() * 0.5;
      attemptRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, Math.round(base * jitter));
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [matchId, mergeBalls, backfillViaRest]);

  useEffect(() => {
    unmountedRef.current = false;
    lastSeqRef.current = 0;
    seenSeqsRef.current.clear();
    setBalls([]);
    connect();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void backfillViaRest();
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          connect();
        }
      }
    };

    const handleOnline = () => {
      void backfillViaRest();
      connect();
    };

    const handleOffline = () => {
      setConnectionStatus("offline");
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      unmountedRef.current = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [matchId, connect, backfillViaRest]);

  return {
    balls,
    connectionStatus,
    viewers,
    announcement,
    lastChatMsg,
    leaderboardUpdate,
    inningsSummary,
    resyncNow: backfillViaRest,
  };
}
