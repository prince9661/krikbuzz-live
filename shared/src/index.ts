import { z } from "zod";

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export interface HealthResponse {
  status: "ok";
}

export interface ReadyResponse {
  status: "ready" | "not_ready";
  checks: {
    mongo: "up" | "down";
    redis: "up" | "down";
  };
}

export type UserRole = "fan" | "admin";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export const signupSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(1, "Name is required").max(80),
});

export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(254),
  password: z.string().min(1, "Password is required").max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

// --- Cricket Domain Types ---

export type ExtrasType = "none" | "wide" | "noball" | "bye" | "legbye";
export type WicketType = "bowled" | "caught" | "lbw" | "runout" | "stumped";

export interface BallExtras {
  type: ExtrasType;
  runs: number;
}

export interface BallWicket {
  type: WicketType;
  playerOut: string;
  fielder: string | null;
}

export interface ScoreSnapshot {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRate: number | null;
}

export interface BallDTO {
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: BallExtras;
  wicket: BallWicket | null;
  isLegal: boolean;
  scoreAfter: ScoreSnapshot;
  commentary: string;
  createdAt: string;
}

export interface TeamInfo {
  name: string;
  shortName: string;
  players: string[];
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal: string | null;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  maidens: number;
}

export interface InningsState {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    wides: number;
    noballs: number;
    byes: number;
    legbyes: number;
    total: number;
  };
  striker: string;
  nonStriker: string;
  currentBowler: string;
  lastOverBowler: string | null;
  nextBatterIndex: number;
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
  currentOverRuns: number;
  currentOverLegalBalls: number;
  currentOverDeliveries: number;
  currentPartnershipRuns: number;
  currentPartnershipBalls: number;
  lastWicket: string | null;
}

export interface MatchScorecard {
  matchId: string;
  cycle: number;
  status: "live" | "paused" | "completed";
  currentInnings: 1 | 2;
  target: number | null;
  requiredRate: number | null;
  result: string | null;
  innings1: InningsState;
  innings2: InningsState | null;
  lastSeq: number;
}

export interface MatchSummary {
  id: string;
  title: string;
  teams: [TeamInfo, TeamInfo];
  cycle: number;
  status: "live" | "paused" | "completed";
  scorecard: MatchScorecard;
}

export const simulateActionSchema = z
  .object({
    action: z.enum(["step", "start", "pause", "reset"]).default("step"),
  })
  .default({ action: "step" });

export type SimulateActionInput = z.infer<typeof simulateActionSchema>;

// --- WebSocket Message Types ---

export interface BallWsMessage extends BallDTO {
  type: "ball";
  serverTs: number;
}

export interface CommentaryWsMessage {
  type: "commentary";
  matchId: string;
  ballSeq: number;
  commentary: string;
}

export interface ChatMessageDTO {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
}

export interface ChatWsMessage {
  type: "chat";
  matchId: string;
  message: ChatMessageDTO;
}

export interface OverScoredWsMessage {
  type: "over_scored";
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  runs: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correct: number;
  total: number;
}

export interface LeaderboardWsMessage {
  type: "leaderboard";
  matchId: string;
  leaderboard: LeaderboardEntry[];
}

export interface InningsSummaryWsMessage {
  type: "innings_summary";
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: string[];
}

export interface PresenceWsMessage {
  type: "presence";
  matchId: string;
  viewers: number;
}

export type PredictionBucket = "0-5" | "6-10" | "11+";

export const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

export type PredictionInput = z.infer<typeof predictionSchema>;

export interface PredictionDTO {
  id: string;
  userId: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  scoredAt: string | null;
  createdAt: string;
}

export const chatMessageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(280, "Message must be at most 280 characters"),
});

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;

export const askQuestionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Question cannot be empty")
    .max(300, "Question must be at most 300 characters"),
});

export type AskQuestionInput = z.infer<typeof askQuestionSchema>;

export const ASK_INTENTS = [
  "score",
  "run_rate",
  "required_rate",
  "target",
  "top_scorer",
  "player_runs",
  "top_wicket_taker",
  "bowler_figures",
  "batter_strike_rate",
  "fours_sixes",
  "last_over",
  "last_wicket",
  "extras",
  "partnership",
  "result",
  "unsupported",
] as const;

export type AskIntent = (typeof ASK_INTENTS)[number];

export const askIntentClassificationSchema = z.object({
  intent: z.enum(ASK_INTENTS),
  playerName: z.string().max(80).optional(),
  innings: z.union([z.literal(1), z.literal(2)]).optional(),
});

export type AskIntentClassification = z.infer<typeof askIntentClassificationSchema>;

export type ServerWsMessage =
  | BallWsMessage
  | CommentaryWsMessage
  | ChatWsMessage
  | OverScoredWsMessage
  | LeaderboardWsMessage
  | InningsSummaryWsMessage
  | PresenceWsMessage;

