// Deterministic order sequences: same seed, same 30 orders, everywhere.
// FNV-1a hashes the seed text, Mulberry32 streams the pseudo-random draws.
// No Math.random, no Date: a duel is a pure function of (seed, botA, botB).

import { ORDERS_PER_DUEL, MIN_ORDER_SIZE, MAX_ORDER_SIZE, MIN_CEILING, MAX_CEILING } from "./rules.js";

export function hashSeedText(seedText) {
  let h = 2166136261;
  const text = String(seedText);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(state) {
  let s = state | 0;
  return function nextRandom() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders for a seed: size 1-5 units, ceiling 8-28 points.
export function ordersFromSeed(seedText) {
  const rand = mulberry32(hashSeedText(seedText));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: MIN_ORDER_SIZE + Math.floor(rand() * (MAX_ORDER_SIZE - MIN_ORDER_SIZE + 1)),
      ceiling: MIN_CEILING + Math.floor(rand() * (MAX_CEILING - MIN_CEILING + 1)),
    });
  }
  return orders;
}

// Short stable hash of a canonical duel log, shown big on the replay screen
// so two runs of the same seed can be compared at a glance.
export function duelLogHash(canonicalLogText) {
  let h1 = 2166136261;
  let h2 = 42424242;
  for (let i = 0; i < canonicalLogText.length; i++) {
    const c = canonicalLogText.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 2654435761);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, "0");
  return hex(h1) + hex(h2);
}
