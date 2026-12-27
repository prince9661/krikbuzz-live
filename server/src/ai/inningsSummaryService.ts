import type { InningsState, MatchScorecard } from "@krikbuzz/shared";
import type { LlmProvider } from "./llmProvider.js";
import { validateNumbersAllowed, validatePlayersAllowed } from "./validator.js";
import { InningsSummaryModel } from "../models/InningsSummary.js";
import type { WsHub } from "../realtime/wsHub.js";

function pickThreeHighlights(
  inn: InningsState,
  scorecard: MatchScorecard,
): { highlights: string[]; allowedNums: Set<number>; allowedPlayers: Set<string> } {
  const batters = Object.values(inn.batters).sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlers = Object.values(inn.bowlers).sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded,
  );

  const topBatter = batters[0];
  const topBowler = bowlers[0];

  const h1 = `${inn.battingTeam} finished on ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate.toFixed(2)}).`;
  const h2 = topBatter
    ? `Top batter: ${topBatter.name} scored ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours} fours, ${topBatter.sixes} sixes).`
    : `Extras contributed ${inn.extras.total} runs.`;
  const h3 =
    inn.innings === 2 && scorecard.result
      ? `Result: ${scorecard.result}.`
      : topBowler
        ? `Best bowler: ${topBowler.name} took ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
        : `Total extras conceded: ${inn.extras.total}.`;

  const allowedNums = new Set<number>([
    inn.runs,
    inn.wickets,
    inn.runRate,
    inn.extras.total,
    ...inn.overs.split(".").map(Number),
  ]);
  if (topBatter) {
    allowedNums.add(topBatter.runs);
    allowedNums.add(topBatter.balls);
    allowedNums.add(topBatter.fours);
    allowedNums.add(topBatter.sixes);
  }
  if (topBowler) {
    allowedNums.add(topBowler.wickets);
    allowedNums.add(topBowler.runsConceded);
    for (const part of topBowler.overs.split(".")) allowedNums.add(Number(part));
  }
  if (scorecard.result) {
    for (const m of scorecard.result.match(/\d+/g) ?? []) {
      allowedNums.add(Number(m));
    }
  }

  const allowedPlayers = new Set<string>();
  if (topBatter) allowedPlayers.add(topBatter.name);
  if (topBowler) allowedPlayers.add(topBowler.name);

  return { highlights: [h1, h2, h3], allowedNums, allowedPlayers };
}

export async function generateInningsSummary(params: {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  scorecard: MatchScorecard;
  llm: LlmProvider | null;
  wsHub?: WsHub;
}): Promise<{ summary: string; highlights: string[] }> {
  const inn = params.innings === 1 ? params.scorecard.innings1 : params.scorecard.innings2;
  if (!inn) {
    return { summary: "Innings data unavailable.", highlights: [] };
  }

  const { highlights, allowedNums, allowedPlayers } = pickThreeHighlights(inn, params.scorecard);
  let summary = `${inn.battingTeam} posted ${inn.runs}/${inn.wickets} (${inn.overs} ov).`;

  if (params.llm) {
    try {
      const phrased = await params.llm.complete({
        systemPrompt:
          "You are writing a one-sentence cricket innings summary from 3 verified highlights. Use ONLY numbers and player names present in the highlights.",
        userPrompt: highlights.join(" "),
        timeoutMs: 3000,
      });
      const candidate = phrased.trim();
      if (
        candidate.length > 10 &&
        candidate.length <= 280 &&
        validateNumbersAllowed(candidate, allowedNums) &&
        validatePlayersAllowed(candidate, allowedPlayers)
      ) {
        summary = candidate;
      }
    } catch {
      // Keep template summary
    }
  }

  await InningsSummaryModel.updateOne(
    { matchId: params.matchId, cycle: params.cycle, innings: params.innings },
    { $set: { summary, highlights } },
    { upsert: true },
  );

  if (params.wsHub) {
    await params.wsHub.publishEvent(params.matchId, {
      type: "innings_summary",
      matchId: params.matchId,
      cycle: params.cycle,
      innings: params.innings,
      summary,
      highlights,
    });
  }

  return { summary, highlights };
}
