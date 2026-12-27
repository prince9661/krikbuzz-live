import type {
  BallDTO,
  BallExtras,
  BallWicket,
  BatterStats,
  BowlerStats,
  InningsState,
  MatchScorecard,
  ScoreSnapshot,
  TeamInfo,
  WicketType,
} from "@krikbuzz/shared";
import { BOWLER_START_INDEX } from "./teams.js";

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completedOvers}.${balls}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcRequiredRate(
  target: number | null,
  runs: number,
  legalBalls: number,
): number | null {
  if (target === null) return null;
  const remainingRuns = Math.max(0, target - runs);
  const remainingBalls = Math.max(0, 120 - legalBalls);
  if (remainingRuns === 0) return 0;
  if (remainingBalls === 0) return null;
  return Number(((remainingRuns * 6) / remainingBalls).toFixed(2));
}

function createBatterStats(name: string): BatterStats {
  return {
    name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    out: false,
    dismissal: null,
  };
}

function createBowlerStats(name: string): BowlerStats {
  return {
    name,
    legalBalls: 0,
    overs: "0.0",
    runsConceded: 0,
    wickets: 0,
    maidens: 0,
  };
}

export function createInningsState(
  innings: 1 | 2,
  battingTeam: TeamInfo,
  bowlingTeam: TeamInfo,
): InningsState {
  const striker = battingTeam.players[0] ?? "Batter 1";
  const nonStriker = battingTeam.players[1] ?? "Batter 2";
  const openingBowler = bowlingTeam.players[BOWLER_START_INDEX] ?? bowlingTeam.players[0] ?? "Bowler 1";

  return {
    innings,
    battingTeam: battingTeam.name,
    bowlingTeam: bowlingTeam.name,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: "0.0",
    runRate: 0,
    extras: {
      wides: 0,
      noballs: 0,
      byes: 0,
      legbyes: 0,
      total: 0,
    },
    striker,
    nonStriker,
    currentBowler: openingBowler,
    lastOverBowler: null,
    nextBatterIndex: 2,
    batters: {
      [striker]: createBatterStats(striker),
      [nonStriker]: createBatterStats(nonStriker),
    },
    bowlers: {
      [openingBowler]: createBowlerStats(openingBowler),
    },
    currentOverRuns: 0,
    currentOverLegalBalls: 0,
    currentOverDeliveries: 0,
    currentPartnershipRuns: 0,
    currentPartnershipBalls: 0,
    lastWicket: null,
  };
}

export function createInitialScorecard(
  matchId: string,
  cycle: number,
  teams: [TeamInfo, TeamInfo],
  lastSeq = 0,
): MatchScorecard {
  return {
    matchId,
    cycle,
    status: "live",
    currentInnings: 1,
    target: null,
    requiredRate: null,
    result: null,
    innings1: createInningsState(1, teams[0], teams[1]),
    innings2: null,
    lastSeq,
  };
}

function cloneInnings(inn: InningsState): InningsState {
  const batters: Record<string, BatterStats> = {};
  for (const [k, v] of Object.entries(inn.batters)) {
    batters[k] = { ...v };
  }
  const bowlers: Record<string, BowlerStats> = {};
  for (const [k, v] of Object.entries(inn.bowlers)) {
    bowlers[k] = { ...v };
  }
  return {
    ...inn,
    extras: { ...inn.extras },
    batters,
    bowlers,
  };
}

export function cloneScorecard(state: MatchScorecard): MatchScorecard {
  return {
    ...state,
    innings1: cloneInnings(state.innings1),
    innings2: state.innings2 ? cloneInnings(state.innings2) : null,
  };
}

export type BallInput = Omit<BallDTO, "scoreAfter" | "commentary" | "createdAt">;

export function applyBall(
  prevState: MatchScorecard,
  ball: BallInput,
  teams: [TeamInfo, TeamInfo],
): MatchScorecard {
  const next = cloneScorecard(prevState);
  next.lastSeq = ball.seq;
  next.cycle = ball.cycle;

  // Ensure innings2 exists if ball is for innings 2
  if (ball.innings === 2 && !next.innings2) {
    next.innings2 = createInningsState(2, teams[1], teams[0]);
    next.currentInnings = 2;
  }

  const battingTeamInfo = ball.innings === 1 ? teams[0] : teams[1];
  const inn = ball.innings === 1 ? next.innings1 : next.innings2!;

  // Ensure striker, nonStriker, bowler exist in stats maps
  if (!inn.batters[ball.striker]) {
    inn.batters[ball.striker] = createBatterStats(ball.striker);
  }
  if (!inn.batters[ball.nonStriker]) {
    inn.batters[ball.nonStriker] = createBatterStats(ball.nonStriker);
  }
  if (!inn.bowlers[ball.bowler]) {
    inn.bowlers[ball.bowler] = createBowlerStats(ball.bowler);
  }

  inn.striker = ball.striker;
  inn.nonStriker = ball.nonStriker;
  inn.currentBowler = ball.bowler;

  const totalBallRuns = ball.runsBat + ball.extras.runs;
  inn.runs += totalBallRuns;
  inn.currentOverRuns += totalBallRuns;
  inn.currentOverDeliveries += 1;

  if (ball.isLegal) {
    inn.legalBalls += 1;
    inn.currentOverLegalBalls += 1;
    inn.currentPartnershipBalls += 1;
  }
  inn.currentPartnershipRuns += totalBallRuns;

  // Extras tracking
  if (ball.extras.type === "wide") {
    inn.extras.wides += ball.extras.runs;
    inn.extras.total += ball.extras.runs;
  } else if (ball.extras.type === "noball") {
    inn.extras.noballs += ball.extras.runs;
    inn.extras.total += ball.extras.runs;
  } else if (ball.extras.type === "bye") {
    inn.extras.byes += ball.extras.runs;
    inn.extras.total += ball.extras.runs;
  } else if (ball.extras.type === "legbye") {
    inn.extras.legbyes += ball.extras.runs;
    inn.extras.total += ball.extras.runs;
  }

  // Batter stats (wides do not count as ball faced; noballs & legal deliveries do)
  const strikerStats = inn.batters[ball.striker]!;
  if (ball.extras.type !== "wide") {
    strikerStats.balls += 1;
    strikerStats.runs += ball.runsBat;
    if (ball.runsBat === 4) strikerStats.fours += 1;
    if (ball.runsBat === 6) strikerStats.sixes += 1;
  }

  // Bowler stats (byes & legbyes are not charged to bowler)
  const bowlerStats = inn.bowlers[ball.bowler]!;
  if (ball.isLegal) {
    bowlerStats.legalBalls += 1;
    bowlerStats.overs = formatOvers(bowlerStats.legalBalls);
  }
  if (ball.extras.type === "wide" || ball.extras.type === "noball") {
    bowlerStats.runsConceded += ball.runsBat + ball.extras.runs;
  } else {
    bowlerStats.runsConceded += ball.runsBat;
  }

  // Wicket handling
  if (ball.wicket) {
    inn.wickets += 1;
    if (ball.wicket.type !== "runout") {
      bowlerStats.wickets += 1;
    }
    const outBatter = inn.batters[ball.wicket.playerOut];
    if (outBatter) {
      outBatter.out = true;
      outBatter.dismissal = formatDismissal(ball.wicket, ball.bowler);
    }
    inn.lastWicket = `${ball.wicket.playerOut} ${outBatter?.runs ?? 0} (${outBatter?.balls ?? 0})`;
    inn.currentPartnershipRuns = 0;
    inn.currentPartnershipBalls = 0;

    if (inn.wickets < 10 && inn.nextBatterIndex < battingTeamInfo.players.length) {
      const incoming = battingTeamInfo.players[inn.nextBatterIndex]!;
      inn.nextBatterIndex += 1;
      inn.batters[incoming] = createBatterStats(incoming);
      if (ball.wicket.playerOut === inn.nonStriker) {
        inn.nonStriker = incoming;
      } else {
        inn.striker = incoming;
      }
    }
  }

  // Strike rotation from runs
  const runsForSwap =
    ball.extras.type === "wide"
      ? Math.max(0, ball.extras.runs - 1)
      : ball.extras.type === "noball"
        ? ball.runsBat
        : ball.runsBat + (ball.extras.type === "bye" || ball.extras.type === "legbye" ? ball.extras.runs : 0);

  if (runsForSwap % 2 === 1) {
    const tmp = inn.striker;
    inn.striker = inn.nonStriker;
    inn.nonStriker = tmp;
  }

  inn.overs = formatOvers(inn.legalBalls);
  inn.runRate = calcRunRate(inn.runs, inn.legalBalls);

  // End of over check (6 legal balls)
  const inningsEndedByOvers = inn.legalBalls >= 120;
  const inningsEndedByAllOut = inn.wickets >= 10;
  const inningsEndedByChase =
    ball.innings === 2 && next.target !== null && inn.runs >= next.target;

  const inningsEnded = inningsEndedByOvers || inningsEndedByAllOut || inningsEndedByChase;

  if (!inningsEnded && inn.currentOverLegalBalls >= 6) {
    if (inn.currentOverRuns === 0) {
      bowlerStats.maidens += 1;
    }
    inn.lastOverBowler = ball.bowler;
    inn.currentOverLegalBalls = 0;
    inn.currentOverRuns = 0;
    inn.currentOverDeliveries = 0;
    // End of over strike swap
    const tmp = inn.striker;
    inn.striker = inn.nonStriker;
    inn.nonStriker = tmp;
  }

  // Innings / Match completion transitions
  if (ball.innings === 1 && inningsEnded) {
    next.target = inn.runs + 1;
    next.currentInnings = 2;
    next.innings2 = createInningsState(2, teams[1], teams[0]);
    next.requiredRate = calcRequiredRate(next.target, 0, 0);
  } else if (ball.innings === 2) {
    next.requiredRate = calcRequiredRate(next.target, inn.runs, inn.legalBalls);
    if (inningsEnded) {
      next.status = "completed";
      const target = next.target ?? next.innings1.runs + 1;
      if (inn.runs >= target) {
        const wicketsLeft = 10 - inn.wickets;
        next.result = `${teams[1].name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}`;
      } else if (inn.runs === target - 1) {
        next.result = "Match tied";
      } else {
        const runMargin = target - 1 - inn.runs;
        next.result = `${teams[0].name} won by ${runMargin} run${runMargin === 1 ? "" : "s"}`;
      }
    }
  }

  return next;
}

function formatDismissal(wicket: BallWicket, bowler: string): string {
  switch (wicket.type) {
    case "bowled":
      return `b ${bowler}`;
    case "lbw":
      return `lbw b ${bowler}`;
    case "caught":
      return wicket.fielder ? `c ${wicket.fielder} b ${bowler}` : `c & b ${bowler}`;
    case "stumped":
      return wicket.fielder ? `st ${wicket.fielder} b ${bowler}` : `st b ${bowler}`;
    case "runout":
      return wicket.fielder ? `run out (${wicket.fielder})` : "run out";
  }
}

export function rebuildScorecardFromBalls(
  matchId: string,
  cycle: number,
  teams: [TeamInfo, TeamInfo],
  balls: BallDTO[],
  lastSeq: number,
): MatchScorecard {
  let state = createInitialScorecard(matchId, cycle, teams, lastSeq);
  for (const ball of balls) {
    state = applyBall(state, ball, teams);
  }
  return state;
}

export function buildTemplateCommentary(ball: Omit<BallDTO, "commentary" | "createdAt">): string {
  const overLabel = `${ball.over}.${ball.ballInOver}`;
  if (ball.wicket) {
    return `${overLabel}: WICKET! ${ball.wicket.playerOut} is out (${ball.wicket.type}) off ${ball.bowler}.`;
  }
  if (ball.extras.type === "wide") {
    return `${overLabel}: ${ball.bowler} bowls a wide, ${ball.extras.runs} extra${ball.extras.runs > 1 ? "s" : ""}.`;
  }
  if (ball.extras.type === "noball") {
    return `${overLabel}: No-ball from ${ball.bowler}! ${ball.runsBat > 0 ? `${ball.striker} scores ${ball.runsBat} off it.` : "Free hit coming up."}`;
  }
  if (ball.extras.type === "bye" || ball.extras.type === "legbye") {
    return `${overLabel}: ${ball.extras.runs} ${ball.extras.type} run${ball.extras.runs > 1 ? "s" : ""} taken by ${ball.striker}.`;
  }
  if (ball.runsBat === 6) {
    return `${overLabel}: SIX! ${ball.striker} launches ${ball.bowler} over the ropes!`;
  }
  if (ball.runsBat === 4) {
    return `${overLabel}: FOUR! ${ball.striker} threads the gap off ${ball.bowler}.`;
  }
  if (ball.runsBat === 0) {
    return `${overLabel}: Dot ball from ${ball.bowler} to ${ball.striker}.`;
  }
  return `${overLabel}: ${ball.striker} pushes ${ball.bowler} for ${ball.runsBat} run${ball.runsBat > 1 ? "s" : ""}.`;
}

function pickNextBowler(
  inn: InningsState,
  bowlingTeam: TeamInfo,
  rng: () => number,
): string {
  if (inn.currentOverLegalBalls > 0 || inn.currentOverDeliveries > 0) {
    return inn.currentBowler;
  }
  const candidates = bowlingTeam.players
    .slice(BOWLER_START_INDEX)
    .filter((p) => {
      if (p === inn.lastOverBowler) return false;
      const stats = inn.bowlers[p];
      return !stats || stats.legalBalls < 24;
    });

  if (candidates.length === 0) {
    // Fallback to any player not bowling consecutive overs and under 4 overs
    const anyEligible = bowlingTeam.players.filter((p) => {
      if (p === inn.lastOverBowler) return false;
      const stats = inn.bowlers[p];
      return !stats || stats.legalBalls < 24;
    });
    const pool = anyEligible.length > 0 ? anyEligible : bowlingTeam.players;
    return pool[Math.floor(rng() * pool.length)] ?? inn.currentBowler;
  }

  return candidates[Math.floor(rng() * candidates.length)] ?? inn.currentBowler;
}

export function generateNextBall(
  currentState: MatchScorecard,
  teams: [TeamInfo, TeamInfo],
  rng: () => number,
): { ball: BallDTO; nextState: MatchScorecard } {
  // If previous cycle completed, start a fresh cycle immediately without resetting seq
  const baseState =
    currentState.status === "completed"
      ? createInitialScorecard(
          currentState.matchId,
          currentState.cycle + 1,
          teams,
          currentState.lastSeq,
        )
      : currentState;

  const inningsNum = baseState.currentInnings;
  const inn = inningsNum === 1 ? baseState.innings1 : baseState.innings2!;
  const bowlingTeam = inningsNum === 1 ? teams[1] : teams[0];

  const bowler = pickNextBowler(inn, bowlingTeam, rng);
  const over = Math.floor(inn.legalBalls / 6) + 1;
  const ballInOver = inn.currentOverDeliveries + 1;
  const seq = baseState.lastSeq + 1;

  // Weighted T20 outcome distribution
  const roll = rng();
  let runsBat = 0;
  let extras: BallExtras = { type: "none", runs: 0 };
  let wicket: BallWicket | null = null;
  let isLegal = true;

  if (roll < 0.04) {
    // Wide
    extras = { type: "wide", runs: 1 };
    isLegal = false;
  } else if (roll < 0.055) {
    // No-ball
    const nbBatRoll = rng();
    runsBat = nbBatRoll < 0.2 ? 4 : nbBatRoll < 0.5 ? 1 : 0;
    extras = { type: "noball", runs: 1 };
    isLegal = false;
  } else if (roll < 0.075) {
    // Leg-bye / Bye
    extras = { type: rng() < 0.65 ? "legbye" : "bye", runs: rng() < 0.8 ? 1 : 2 };
  } else if (roll < 0.125) {
    // Wicket
    const wTypes: WicketType[] = ["caught", "bowled", "lbw", "runout", "stumped"];
    const wType = wTypes[Math.floor(rng() * wTypes.length)] ?? "caught";
    const fielder =
      wType === "caught" || wType === "runout" || wType === "stumped"
        ? (bowlingTeam.players[Math.floor(rng() * bowlingTeam.players.length)] ?? null)
        : null;
    const playerOut =
      wType === "runout" && rng() < 0.35 ? inn.nonStriker : inn.striker;
    wicket = { type: wType, playerOut, fielder };
  } else if (roll < 0.41) {
    runsBat = 0;
  } else if (roll < 0.72) {
    runsBat = 1;
  } else if (roll < 0.81) {
    runsBat = 2;
  } else if (roll < 0.83) {
    runsBat = 3;
  } else if (roll < 0.945) {
    runsBat = 4;
  } else {
    runsBat = 6;
  }

  const partialBall: BallInput = {
    matchId: baseState.matchId,
    seq,
    cycle: baseState.cycle,
    innings: inningsNum,
    over,
    ballInOver,
    striker: inn.striker,
    nonStriker: inn.nonStriker,
    bowler,
    runsBat,
    extras,
    wicket,
    isLegal,
  };

  const nextState = applyBall(baseState, partialBall, teams);
  const activeInnings =
    inningsNum === 1 ? nextState.innings1 : (nextState.innings2 ?? nextState.innings1);

  const scoreAfter: ScoreSnapshot = {
    runs: activeInnings.runs,
    wickets: activeInnings.wickets,
    legalBalls: activeInnings.legalBalls,
    overs: activeInnings.overs,
    runRate: activeInnings.runRate,
    target: nextState.target,
    requiredRate: nextState.requiredRate,
  };

  const ballWithoutText = { ...partialBall, scoreAfter };
  const commentary = buildTemplateCommentary(ballWithoutText);

  const ball: BallDTO = {
    ...ballWithoutText,
    commentary,
    createdAt: new Date().toISOString(),
  };

  return { ball, nextState };
}
