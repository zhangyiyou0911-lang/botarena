// The bot interface and the built-in deterministic roster.
//
// A bot is a plain object { id, name, version, tagline, bid(state) }.
// bid(state) receives only what a bot may see and returns an integer bid
// or null to pass. State: { order, ordersLeft, capacityLeft, rivalCapacityLeft,
// seat, history } where history holds every revealed order so far.
// Same state in, same bid out: no randomness, no clock, no network.

import { orderCost } from "./rules.js";

function guard(state, bid) {
  const cost = orderCost(state.order);
  if (state.capacityLeft < state.order.size) return null;
  if (state.order.ceiling <= cost) return null;
  if (bid === null || bid <= cost || bid > state.order.ceiling) return null;
  return Math.floor(bid);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Razor: volume hunter. Bids one point above cost and takes everything it can carry.
export const RazorBot = {
  id: "razor", name: "RAZOR", version: "1.0",
  tagline: "cost + 1, every order, no mercy",
  bid(state) { return guard(state, orderCost(state.order) + 1); },
};

// Baron: margin aristocrat. Always asks the ceiling and waits for empty rooms.
export const BaronBot = {
  id: "baron", name: "BARON", version: "1.0",
  tagline: "the ceiling, or nothing",
  bid(state) { return guard(state, state.order.ceiling); },
};

// Balance: splits the surplus with the house, halfway between cost and ceiling.
export const BalanceBot = {
  id: "balance", name: "BALANCE", version: "1.0",
  tagline: "half the surplus, every time",
  bid(state) {
    const cost = orderCost(state.order);
    return guard(state, cost + Math.ceil((state.order.ceiling - cost) * 0.5));
  },
};

// Pacer: reads the clock. Rich in capacity with few orders left, it discounts;
// poor in capacity early, it protects margin.
export const PacerBot = {
  id: "pacer", name: "PACER", version: "1.0",
  tagline: "capacity-aware: discounts as orders run out",
  bid(state) {
    const cost = orderCost(state.order);
    const pressure = clamp(1 - state.capacityLeft / (3 * Math.max(1, state.ordersLeft)), 0.12, 0.9);
    return guard(state, cost + Math.ceil((state.order.ceiling - cost) * pressure));
  },
};

// Vulture: only circles fat orders. Needs at least 4 points of profit per
// capacity unit at its bid, otherwise it lets the order rot.
export const VultureBot = {
  id: "vulture", name: "VULTURE", version: "1.0",
  tagline: "only fat orders: 4+ profit per unit",
  bid(state) {
    const cost = orderCost(state.order);
    const bid = cost + Math.ceil((state.order.ceiling - cost) * 0.35);
    if ((bid - cost) / state.order.size < 4) return null;
    return guard(state, bid);
  },
};

// Hoarder: preserves capacity for the endgame, bidding high early and
// dumping everything in the last six orders.
export const HoarderBot = {
  id: "hoarder", name: "HOARDER", version: "1.0",
  tagline: "saves capacity, raids the endgame",
  bid(state) {
    const cost = orderCost(state.order);
    const share = state.ordersLeft <= 6 ? 0.08 : 0.72;
    return guard(state, cost + Math.ceil((state.order.ceiling - cost) * share));
  },
};

// Taktik v1: premium specialist. Only single-unit orders with a rich ceiling,
// always at the ceiling. The version-comparison screen's "before".
export const TaktikV1Bot = {
  id: "taktik-v1", name: "TAKTIK", version: "v1",
  tagline: "v1: single-unit premium orders, at ceiling",
  bid(state) {
    if (state.order.size !== 1 || state.order.ceiling < 12) return null;
    return guard(state, state.order.ceiling);
  },
};

// Taktik v2: the lesson of v1, learned. Prey widened to two-unit orders with
// a rich ceiling, and the bid drops to 55% of the surplus instead of the
// ceiling, so it actually wins the orders it hunts. The version-comparison
// screen proves the delta against the same opponents on identical seeds.
export const TaktikV2Bot = {
  id: "taktik-v2", name: "TAKTIK", version: "v2",
  tagline: "v2: two-unit prey, bids 55% of surplus",
  bid(state) {
    if (state.order.size > 2 || state.order.ceiling < 14) return null;
    const cost = orderCost(state.order);
    return guard(state, cost + Math.ceil((state.order.ceiling - cost) * 0.55));
  },
};

export const BUILT_IN_BOTS = [
  RazorBot, BaronBot, BalanceBot, PacerBot,
  VultureBot, HoarderBot, TaktikV1Bot, TaktikV2Bot,
];

export function botById(id) {
  return BUILT_IN_BOTS.find((b) => b.id === id) || BUILT_IN_BOTS[0];
}
