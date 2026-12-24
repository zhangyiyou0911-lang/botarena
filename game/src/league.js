// Leaderboard and version comparison, both driven by the real engine.
// Fixed seed sets make every table reproducible: rerun it, get the same rows.

import { runMatch } from "./duel-engine.js";
import { BUILT_IN_BOTS, botById } from "./bots.js";

export const LEAGUE_SEEDS = Array.from({ length: 40 }, (_, i) => `league-${1000 + i}`);
export const VERSION_SEEDS = Array.from({ length: 12 }, (_, i) => `versus-${2000 + i}`);

// Round-robin of all built-in bots: each pair meets on every league seed,
// each match already plays both seat orders. 3 points per win, 1 per draw.
export function runRoundRobinLeaderboard(bots = BUILT_IN_BOTS, seeds = LEAGUE_SEEDS) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, averageScore: 0,
  }]));
  const matrix = {};
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const x = bots[i]; const y = bots[j];
      let xWins = 0; let yWins = 0; let draws = 0;
      for (const seed of seeds) {
        const m = runMatch(seed, x, y);
        const rx = table.get(x.id); const ry = table.get(y.id);
        rx.played++; ry.played++;
        rx.totalScore += m.totalX; ry.totalScore += m.totalY;
        if (m.winner === x.id) { rx.wins++; ry.losses++; rx.leaguePoints += 3; xWins++; }
        else if (m.winner === y.id) { ry.wins++; rx.losses++; ry.leaguePoints += 3; yWins++; }
        else { rx.draws++; ry.draws++; rx.leaguePoints++; ry.leaguePoints++; draws++; }
      }
      matrix[`${x.id}|${y.id}`] = { xWins, yWins, draws };
    }
  }
  const rows = [...table.values()];
  for (const r of rows) r.averageScore = r.played ? r.totalScore / r.played : 0;
  rows.sort((a, b) => b.leaguePoints - a.leaguePoints
    || b.averageScore - a.averageScore || a.bot.id.localeCompare(b.bot.id));
  return { rows, matrix, seedsPerPair: seeds.length };
}

// Version comparison: version X and version Y face the same three opponents
// on the same seeds. Reports the score delta and every order whose winner
// changed between the two versions, so a one-line change is fully auditable.
export function compareBotVersions(versionXId, versionYId, opponentIds, seeds = VERSION_SEEDS) {
  const x = botById(versionXId);
  const y = botById(versionYId);
  const matchups = opponentIds.map((oppId) => {
    const opp = botById(oppId);
    let scoreX = 0; let scoreY = 0; let oppVsX = 0; let oppVsY = 0;
    const changedOrders = [];
    for (const seed of seeds) {
      const mx = runMatch(seed, x, opp);
      const my = runMatch(seed, y, opp);
      scoreX += mx.totalX; oppVsX += mx.totalY;
      scoreY += my.totalX; oppVsY += my.totalY;
      for (const legName of ["leg1", "leg2"]) {
        const rowsX = mx[legName].rows; const rowsY = my[legName].rows;
        for (let i = 0; i < rowsX.length; i++) {
          const winnerX = rowsX[i].winner === null ? "none"
            : (legName === "leg1" ? rowsX[i].winner === "A" : rowsX[i].winner === "B") ? "version" : "opponent";
          const winnerY = rowsY[i].winner === null ? "none"
            : (legName === "leg1" ? rowsY[i].winner === "A" : rowsY[i].winner === "B") ? "version" : "opponent";
          if (winnerX !== winnerY) {
            changedOrders.push({
              seed, leg: legName === "leg1" ? 1 : 2, orderIndex: i,
              size: rowsX[i].size, ceiling: rowsX[i].ceiling,
              bidX: legName === "leg1" ? rowsX[i].bidA : rowsX[i].bidB,
              bidY: legName === "leg1" ? rowsY[i].bidA : rowsY[i].bidB,
              from: winnerX, to: winnerY,
            });
          }
        }
      }
    }
    return { opponent: opp, scoreX, scoreY, oppVsX, oppVsY, changedOrders };
  });
  const totalX = matchups.reduce((s, m) => s + m.scoreX, 0);
  const totalY = matchups.reduce((s, m) => s + m.scoreY, 0);
  const changedCount = matchups.reduce((s, m) => s + m.changedOrders.length, 0);
  return { x, y, matchups, totalX, totalY, delta: totalY - totalX, changedCount, seeds };
}
