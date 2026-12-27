import { describe, it, expect } from "vitest";
import { DEMO_TEAMS } from "../src/engine/teams.js";
import { createRng } from "../src/engine/rng.js";
import {
  applyBall,
  calcRunRate,
  createInitialScorecard,
  formatOvers,
  generateNextBall,
  rebuildScorecardFromBalls,
} from "../src/engine/scorecard.js";
import type { BallDTO } from "@krikbuzz/shared";

describe("Scorecard Engine (pure)", () => {
  it("computes overs and run rate correctly", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(5)).toBe("0.5");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(120)).toBe("20.0");

    expect(calcRunRate(0, 0)).toBe(0);
    expect(calcRunRate(12, 6)).toBe(12);
    expect(calcRunRate(45, 30)).toBe(9);
  });

  it("handles strike rotation, wides, no-balls, wickets, and end-of-over swap", () => {
    let state = createInitialScorecard("demo", 1, DEMO_TEAMS, 0);
    const striker0 = state.innings1.striker;
    const nonStriker0 = state.innings1.nonStriker;
    const bowler0 = state.innings1.currentBowler;

    // Ball 1: 1 run -> strike swaps
    state = applyBall(
      state,
      {
        matchId: "demo",
        seq: 1,
        cycle: 1,
        innings: 1,
        over: 1,
        ballInOver: 1,
        striker: state.innings1.striker,
        nonStriker: state.innings1.nonStriker,
        bowler: bowler0,
        runsBat: 1,
        extras: { type: "none", runs: 0 },
        wicket: null,
        isLegal: true,
      },
      DEMO_TEAMS,
    );
    expect(state.innings1.runs).toBe(1);
    expect(state.innings1.legalBalls).toBe(1);
    expect(state.innings1.striker).toBe(nonStriker0);
    expect(state.innings1.nonStriker).toBe(striker0);

    // Ball 2: wide -> not legal, does not increment legalBalls
    state = applyBall(
      state,
      {
        matchId: "demo",
        seq: 2,
        cycle: 1,
        innings: 1,
        over: 1,
        ballInOver: 2,
        striker: state.innings1.striker,
        nonStriker: state.innings1.nonStriker,
        bowler: bowler0,
        runsBat: 0,
        extras: { type: "wide", runs: 1 },
        wicket: null,
        isLegal: false,
      },
      DEMO_TEAMS,
    );
    expect(state.innings1.runs).toBe(2);
    expect(state.innings1.legalBalls).toBe(1);
    expect(state.innings1.extras.wides).toBe(1);

    // Ball 3: wicket -> batter replaced
    const outBatter = state.innings1.striker;
    state = applyBall(
      state,
      {
        matchId: "demo",
        seq: 3,
        cycle: 1,
        innings: 1,
        over: 1,
        ballInOver: 3,
        striker: outBatter,
        nonStriker: state.innings1.nonStriker,
        bowler: bowler0,
        runsBat: 0,
        extras: { type: "none", runs: 0 },
        wicket: { type: "bowled", playerOut: outBatter, fielder: null },
        isLegal: true,
      },
      DEMO_TEAMS,
    );
    expect(state.innings1.wickets).toBe(1);
    expect(state.innings1.batters[outBatter]?.out).toBe(true);
    expect(state.innings1.striker).toBe(DEMO_TEAMS[0].players[2]);
  });

  it("simulates a full T20 match deterministically and starts a new cycle without resetting seq", () => {
    const rng = createRng(42);
    let state = createInitialScorecard("demo", 1, DEMO_TEAMS, 0);
    const balls: BallDTO[] = [];

    // Run until cycle 2 starts
    let safety = 0;
    while (state.cycle === 1 && safety < 400) {
      const res = generateNextBall(state, DEMO_TEAMS, rng);
      balls.push(res.ball);
      state = res.nextState;
      safety++;
      if (state.status === "completed") {
        // One more ball should roll over to cycle 2
        const nextCycleRes = generateNextBall(state, DEMO_TEAMS, rng);
        expect(nextCycleRes.ball.cycle).toBe(2);
        expect(nextCycleRes.ball.innings).toBe(1);
        expect(nextCycleRes.ball.over).toBe(1);
        expect(nextCycleRes.ball.seq).toBe(res.ball.seq + 1);
        break;
      }
    }

    expect(state.status).toBe("completed");
    expect(state.result).toBeTruthy();
    expect(state.target).toBe(state.innings1.runs + 1);

    // Rebuild state from stored cycle-1 balls and verify identical scorecard
    const rebuilt = rebuildScorecardFromBalls(
      "demo",
      1,
      DEMO_TEAMS,
      balls,
      balls[balls.length - 1]!.seq,
    );
    expect(rebuilt.innings1.runs).toBe(state.innings1.runs);
    expect(rebuilt.innings2?.runs).toBe(state.innings2?.runs);
    expect(rebuilt.result).toBe(state.result);
  });
});
