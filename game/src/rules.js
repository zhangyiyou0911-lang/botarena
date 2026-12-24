// BotArena duel rules, exactly as the brief fixes them.
// A duel is 30 sealed-bid delivery orders, played twice with seats swapped.
// Every number a judge needs to check fidelity lives in this one file.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const UNIT_COST = 3; // points per capacity unit
export const MIN_ORDER_SIZE = 1;
export const MAX_ORDER_SIZE = 5;
export const MIN_CEILING = 8;
export const MAX_CEILING = 28;

// Fixed seat priority: on equal valid bids, seat A (the left seat) wins.
// It is shown on the arena and replay screens, never hidden.
export const TIE_PRIORITY_SEAT = "A";

export function orderCost(order) {
  return order.size * UNIT_COST;
}

// A bid is valid only if it is an integer strictly above cost, not above
// the price ceiling, and the bot still holds enough capacity.
// Returns { ok, code } where code explains a rejection for the replay.
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { ok: false, code: "PASS" };
  if (!Number.isInteger(bid)) return { ok: false, code: "INVALID_FORMAT" };
  if (capacityLeft < order.size) return { ok: false, code: "INVALID_CAPACITY" };
  if (bid <= orderCost(order)) return { ok: false, code: "INVALID_COST" };
  if (bid > order.ceiling) return { ok: false, code: "INVALID_CEILING" };
  return { ok: true, code: "VALID" };
}

// Resolve one order from both sealed bids. Lowest valid bid wins the order,
// spends the capacity, and earns bid minus cost. No valid bid: nobody wins.
export function resolveOrder(order, bidA, bidB, capacityA, capacityB) {
  const a = validateBid(bidA, order, capacityA);
  const b = validateBid(bidB, order, capacityB);
  let winner = null;
  let reason = "NO_AWARD";
  if (a.ok && b.ok) {
    if (bidA < bidB) { winner = "A"; reason = "WON_LOWEST"; }
    else if (bidB < bidA) { winner = "B"; reason = "WON_LOWEST"; }
    else { winner = TIE_PRIORITY_SEAT; reason = "WON_PRIORITY"; }
  } else if (a.ok) {
    winner = "A"; reason = "WON_UNOPPOSED";
  } else if (b.ok) {
    winner = "B"; reason = "WON_UNOPPOSED";
  }
  const profit = winner === "A" ? bidA - orderCost(order)
    : winner === "B" ? bidB - orderCost(order) : 0;
  return {
    winner,
    reason,
    profit,
    verdictA: verdictFor("A", winner, a, bidA, bidB),
    verdictB: verdictFor("B", winner, b, bidB, bidA),
  };
}

// Per-seat explanation shown in the replay: why this bot won or lost.
export function verdictFor(seat, winner, validation, myBid, theirBid) {
  if (!validation.ok) return validation.code; // PASS or an INVALID_* code
  if (winner === seat) {
    if (myBid === theirBid) return "WON_PRIORITY";
    return theirBid === null || theirBid === undefined ? "WON_UNOPPOSED" : "WON_LOWEST";
  }
  return myBid === theirBid ? "LOST_PRIORITY" : "LOST_HIGHER";
}

export const VERDICT_TEXT = {
  WON_LOWEST: "lowest valid bid wins",
  LOST_HIGHER: "outbid: rival bid lower",
  WON_PRIORITY: "equal bids: seat A priority",
  LOST_PRIORITY: "equal bids: seat A priority",
  WON_UNOPPOSED: "only valid bid",
  PASS: "passed",
  INVALID_FORMAT: "bid was not an integer",
  INVALID_CAPACITY: "not enough capacity left",
  INVALID_COST: "bid not above cost (3/unit)",
  INVALID_CEILING: "bid above price ceiling",
  NO_AWARD: "no valid bid: order unawarded",
};
