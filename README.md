# BotArena — sealed-bid duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zhangyiyou0911-lang/botarena/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zhangyiyou0911-lang/botarena/reward.svg)

Entry for the make.fun bounty [Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

A complete, playable browser app where deterministic bot strategies duel over
sealed-bid delivery orders, with move-by-move replays, a round-robin
leaderboard, and a version comparison that audits every changed order.

## The duel

- Exactly **30 delivery orders** per duel; each needs **1–5 capacity units**
  and pays at most **8–28 points** (the price ceiling).
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling, and their own
  remaining capacity, then submit one hidden integer bid or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and
  the bot holds enough capacity. The **lowest valid bid wins**, spends the
  capacity, and earns **bid − cost**. Equal valid bids go to **seat A**
  (fixed tie priority, shown on screen). No valid bid: the order is unawarded.
- Every order sequence is **played twice with seats swapped** on identical
  orders. Higher total score wins the match; equal totals draw.

## Determinism and replay

Orders come from the seed alone (FNV-1a + Mulberry32, no `Math.random`, no
clock). The same seed and the same two bots always produce exactly the same
duel log; the replay screen shows the seed and a short hash of the canonical
log in large type, steps through every order, and explains why each order
was won or lost (lowest bid, seat priority, unopposed, pass, or the exact
invalid-bid reason). Importing a log recomputes it from its seed and
verifies the hash before trusting it.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward and back order by order with both bids, the winner, capacity left
   and running score visible; leg 2 swaps seats.
2. **Replay** — open any finished duel from its seed (or an imported log) and
   step through every order with the win/loss reason for each.
3. **Leaderboard** — round-robin of all built-in bots, each pair on 40 fixed
   seeds with both seat orders: wins, draws, losses, league points
   (3 per win, 1 per draw) and average score, with a podium.
4. **Version comparison** — TAKTIK v1 vs v2 against the same three opponents
   on the same seeds: score delta plus the orders whose winner changed.
5. **Developer page** — the bot interface and JSON export/import of a full
   duel log with hash verification.

## Built-in bots (all deterministic)

RAZOR (cost + 1 volume), BARON (always ceiling), BALANCE (half the surplus),
PACER (capacity-aware discounting), VULTURE (only fat orders),
HOARDER (endgame raid), TAKTIK v1 (single-unit premium at ceiling) and
TAKTIK v2 (two-unit prey at 55% of surplus — the version that learned).

## Open the app

Static files, no build step, no network requests. Serve `game/` with any
static HTTP server and open it in desktop Chrome, e.g.:

```sh
cd game && python3 -m http.server 8080   # then http://localhost:8080
```

Screenshot states are deep-linkable, e.g.
`index.html?screen=arena&a=pacer&b=hoarder&seed=1046&step=17`,
`?screen=replay&seed=1046&step=17`, `?screen=league`, `?screen=versions`.

## Bot interface

A bot is a JavaScript object; `bid(state)` receives only visible state and
returns an integer bid or `null` to pass:

```js
export const MyBot = {
  id: "my-bot", name: "MYBOT", version: "1.0",
  tagline: "what it does, in one line",
  bid(state) {
    // state = { order: {size, ceiling}, ordersLeft,
    //           capacityLeft, rivalCapacityLeft, seat, history }
    const cost = state.order.size * 3;
    if (state.capacityLeft < state.order.size) return null;
    return cost + 2; // must be > cost and <= ceiling to be valid
  },
};
```

To add a bot: define it in `game/src/bots.js` and add it to `BUILT_IN_BOTS`.
It immediately joins the arena, replay, leaderboard and version comparison.

## Layout

- `game/index.html`, `game/style.css` — shell and broadcast look
- `game/src/rules.js` — duel rules, bid validation, verdict taxonomy
- `game/src/seeded-orders.js` — seed → orders, duel-log hash
- `game/src/bots.js` — bot interface and the built-in roster
- `game/src/duel-engine.js` — match runner, JSON export/import, verification
- `game/src/league.js` — round-robin leaderboard, version comparison
- `game/src/arena-app.js` — the five screens
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output`
- `vendor/makefun-game.ts` — make.fun's dossier library, unchanged

MIT licensed; see `LICENSE`.
