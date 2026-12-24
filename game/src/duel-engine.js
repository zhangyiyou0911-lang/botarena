// The duel engine: pure, deterministic, replayable.
// runMatch(seed, botX, botY) plays the 30 orders twice with seats swapped
// and returns the full log. Export the log as JSON, import it anywhere,
// and verifyReplayLog recomputes it from the seed to prove it is genuine.

import { START_CAPACITY, resolveOrder } from "./rules.js";
import { ordersFromSeed, duelLogHash } from "./seeded-orders.js";
import { botById } from "./bots.js";

// One playing of the order sequence. seatABot sits in seat A (tie priority).
export function runLeg(seedText, seatABot, seatBBot) {
  const orders = ordersFromSeed(seedText);
  let capacityA = START_CAPACITY;
  let capacityB = START_CAPACITY;
  let scoreA = 0;
  let scoreB = 0;
  const history = [];
  const rows = orders.map((order, i) => {
    const stateA = {
      order, ordersLeft: orders.length - i, seat: "A",
      capacityLeft: capacityA, rivalCapacityLeft: capacityB, history,
    };
    const stateB = {
      order, ordersLeft: orders.length - i, seat: "B",
      capacityLeft: capacityB, rivalCapacityLeft: capacityA, history,
    };
    const bidA = seatABot.bid(stateA);
    const bidB = seatBBot.bid(stateB);
    const outcome = resolveOrder(order, bidA, bidB, capacityA, capacityB);
    if (outcome.winner === "A") { capacityA -= order.size; scoreA += outcome.profit; }
    if (outcome.winner === "B") { capacityB -= order.size; scoreB += outcome.profit; }
    const row = {
      index: i, size: order.size, ceiling: order.ceiling,
      bidA, bidB, winner: outcome.winner, reason: outcome.reason,
      verdictA: outcome.verdictA, verdictB: outcome.verdictB,
      profit: outcome.profit, capacityA, capacityB, scoreA, scoreB,
    };
    history.push(row);
    return row;
  });
  return { seatA: seatABot.id, seatB: seatBBot.id, rows, scoreA, scoreB, capacityA, capacityB };
}

// A full match: leg 1 as drawn, leg 2 with seats swapped on identical orders.
// Higher total score wins the match; equal totals are a draw.
export function runMatch(seedText, botX, botY) {
  const leg1 = runLeg(seedText, botX, botY);
  const leg2 = runLeg(seedText, botY, botX);
  const totalX = leg1.scoreA + leg2.scoreB;
  const totalY = leg1.scoreB + leg2.scoreA;
  const match = {
    format: "botarena-duel-log/v1",
    seed: String(seedText),
    botX: botX.id, botY: botY.id,
    leg1, leg2, totalX, totalY,
    winner: totalX > totalY ? botX.id : totalY > totalX ? botY.id : null,
  };
  match.hash = duelLogHash(canonicalMatchText(match));
  return match;
}

// Canonical text the hash covers: fixed field order, nulls kept, so the same
// duel always hashes the same on any machine.
export function canonicalMatchText(match) {
  const leg = (l) => l.rows.map((r) => [
    r.index, r.size, r.ceiling, r.bidA, r.bidB, r.winner, r.profit,
    r.capacityA, r.capacityB, r.scoreA, r.scoreB,
  ].join(",")).join(";");
  return [match.format, match.seed, match.botX, match.botY,
    leg(match.leg1), leg(match.leg2), match.totalX, match.totalY].join("|");
}

// JSON export of a full duel log, for the developer page.
export function exportDuelLogJson(match) {
  return JSON.stringify(match, null, 2);
}

// JSON import: parse, then verify by recomputing from the seed. A tampered
// or foreign log fails verification instead of being trusted.
export function importDuelLogJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (parsed.format !== "botarena-duel-log/v1") {
    throw new Error("not a botarena-duel-log/v1 document");
  }
  const verdict = verifyReplayLog(parsed);
  return { log: parsed, verified: verdict.ok, detail: verdict.detail };
}

export function verifyReplayLog(log) {
  const recomputed = runMatch(log.seed, botById(log.botX), botById(log.botY));
  const ok = recomputed.hash === log.hash
    && recomputed.totalX === log.totalX && recomputed.totalY === log.totalY;
  return {
    ok,
    detail: ok
      ? `recomputed from seed "${log.seed}": hash ${recomputed.hash} matches`
      : `hash mismatch: log says ${log.hash}, recomputed ${recomputed.hash}`,
  };
}
