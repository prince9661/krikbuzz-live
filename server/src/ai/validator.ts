import type { BallDTO } from "@krikbuzz/shared";
import { DEMO_TEAMS } from "../engine/teams.js";

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

const ALL_KNOWN_PLAYERS = [...DEMO_TEAMS[0].players, ...DEMO_TEAMS[1].players];

export function extractNumbersFromText(text: string): number[] {
  const nums: number[] = [];
  const digitMatches = text.match(/\d+(?:\.\d+)?/g) ?? [];
  for (const m of digitMatches) {
    const n = Number(m);
    if (!Number.isNaN(n)) nums.push(n);
  }

  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const w of words) {
    if (w in NUMBER_WORDS) {
      nums.push(NUMBER_WORDS[w]!);
    }
  }
  return nums;
}

export function validateNumbersAllowed(text: string, allowedNumbers: Set<number>): boolean {
  const found = extractNumbersFromText(text);
  for (const n of found) {
    if (!allowedNumbers.has(n)) {
      return false;
    }
  }
  return true;
}

export function validatePlayersAllowed(text: string, allowedPlayers: Set<string>): boolean {
  const lower = text.toLowerCase();
  const allowedLower = new Set(Array.from(allowedPlayers).map((p) => p.toLowerCase()));

  for (const player of ALL_KNOWN_PLAYERS) {
    const pLower = player.toLowerCase();
    const parts = pLower.split(/\s+/);
    const firstName = parts[0] ?? "";
    const lastName = parts[parts.length - 1] ?? "";

    // Check full name
    if (lower.includes(pLower) && !allowedLower.has(pLower)) {
      return false;
    }
    // Check last name if unique enough (>=4 chars)
    if (lastName.length >= 4 && new RegExp(`\\b${lastName}\\b`, "i").test(lower)) {
      const matchesAllowed = Array.from(allowedLower).some((ap) => ap.includes(lastName));
      if (!matchesAllowed) return false;
    }
    // Check first name if >=4 chars
    if (firstName.length >= 4 && new RegExp(`\\b${firstName}\\b`, "i").test(lower)) {
      const matchesAllowed = Array.from(allowedLower).some((ap) => ap.includes(firstName));
      if (!matchesAllowed) return false;
    }
  }
  return true;
}

export function isSingleSentence(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0 || trimmed.length > 220) return false;
  // Disallow newlines
  if (/[\r\n]/.test(trimmed)) return false;
  // Allow sentence-ending punctuation only at the very end (ignore decimal numbers like 1.2)
  const withoutDecimals = trimmed.replace(/\d+\.\d+/g, "0");
  const internalStops = withoutDecimals.slice(0, -1).match(/[.!?]/g);
  return !internalStops || internalStops.length === 0;
}

export function validateBallCommentary(line: string, ball: BallDTO): boolean {
  if (!isSingleSentence(line)) return false;

  const allowedNums = new Set<number>([
    ball.over,
    ball.ballInOver,
    ball.runsBat,
    ball.extras.runs,
    ball.runsBat + ball.extras.runs,
    ball.scoreAfter.runs,
    ball.scoreAfter.wickets,
    ball.scoreAfter.legalBalls,
  ]);

  if (!validateNumbersAllowed(line, allowedNums)) return false;

  const allowedPlayers = new Set<string>([ball.striker, ball.nonStriker, ball.bowler]);
  if (ball.wicket?.playerOut) allowedPlayers.add(ball.wicket.playerOut);
  if (ball.wicket?.fielder) allowedPlayers.add(ball.wicket.fielder);

  return validatePlayersAllowed(line, allowedPlayers);
}
