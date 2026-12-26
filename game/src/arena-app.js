/* BotArena: deterministic sealed-bid duel with swapped seats.
 * Lowest valid bid wins; tie rule: seat A priority.
 * Replay: seed + bots, order verdicts and log hash verification.
 * Round-robin leaderboard and version audit track scores and changed orders.
 */

import { BUILT_IN_BOTS, botById } from "./bots.js";
import { runMatch, exportDuelLogJson, importDuelLogJson, verifyReplayLog } from "./duel-engine.js";
import { runRoundRobinLeaderboard, compareBotVersions } from "./league.js";
import { VERDICT_TEXT, orderCost } from "./rules.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("screen") || "arena",
  botA: params.get("a") || "pacer",
  botB: params.get("b") || "hoarder",
  seed: params.get("seed") || "1046",
  leg: Number(params.get("leg") || 1),
  step: Number(params.get("step") || 17), // orders revealed in current leg
  playing: false,
  timer: null,
  imported: null,
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const botLabel = (b) => `${b.name}${b.version.startsWith("v") ? " " + b.version : ""}`;

// Distinct robot silhouettes per bot: antenna, ears, crest, halo, horns...
export function robotSvg(botId, color, size = 140) {
  const deco = {
    razor: `<path d="M50 6 L58 30 L42 30 Z" fill="${color}"/>`,
    baron: `<path d="M28 30 L36 8 L50 24 L64 8 L72 30 Z" fill="#facc15"/>`,
    balance: `<rect x="18" y="24" width="64" height="6" rx="3" fill="${color}"/><circle cx="18" cy="36" r="7" fill="${color}"/><circle cx="82" cy="36" r="7" fill="${color}"/>`,
    pacer: `<circle cx="50" cy="16" r="11" fill="none" stroke="${color}" stroke-width="5"/><path d="M50 16 L50 8 M50 16 L57 20" stroke="${color}" stroke-width="4"/>`,
    vulture: `<path d="M22 34 Q50 2 78 34 L66 34 Q50 16 34 34 Z" fill="${color}"/>`,
    hoarder: `<rect x="30" y="8" width="40" height="20" rx="4" fill="${color}"/><rect x="42" y="2" width="16" height="10" rx="3" fill="${color}"/>`,
    "taktik-v1": `<path d="M50 4 L54 28 L46 28 Z" fill="${color}"/><circle cx="50" cy="4" r="5" fill="#facc15"/>`,
    "taktik-v2": `<path d="M38 28 L50 2 L62 28 Z" fill="${color}"/><circle cx="50" cy="2" r="6" fill="#facc15"/><path d="M24 40 L10 26 M76 40 L90 26" stroke="${color}" stroke-width="6" stroke-linecap="round"/>`,
  }[botId] || "";
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${botId} robot">
    ${deco}
    <rect x="22" y="30" width="56" height="44" rx="12" fill="#16264a" stroke="${color}" stroke-width="4"/>
    <circle cx="38" cy="50" r="6" fill="${color}"/><circle cx="62" cy="50" r="6" fill="${color}"/>
    <rect x="38" y="63" width="24" height="5" rx="2.5" fill="${color}"/>
    <rect x="14" y="44" width="8" height="18" rx="4" fill="${color}"/>
    <rect x="78" y="44" width="8" height="18" rx="4" fill="${color}"/>
    <rect x="34" y="78" width="32" height="14" rx="6" fill="${color}" opacity="0.85"/>
  </svg>`;
}

function botOptions(selected) {
  return BUILT_IN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selected ? " selected" : ""}>${botLabel(b)}</option>`).join("");
}

function matchControls() {
  return `<div class="controls">
    <label>SEAT A BOT<select id="selA">${botOptions(state.botA)}</select></label>
    <label>SEAT B BOT<select id="selB">${botOptions(state.botB)}</select></label>
    <label>SEED<input type="text" id="seedIn" value="${esc(state.seed)}" size="10"></label>
    <button class="btn primary" id="runBtn">RUN DUEL</button>
  </div>`;
}

function bindMatchControls(rerender) {
  document.getElementById("runBtn").onclick = () => {
    state.botA = document.getElementById("selA").value;
    state.botB = document.getElementById("selB").value;
    state.seed = document.getElementById("seedIn").value.trim() || "1";
    state.leg = 1; state.step = 0; stopPlay();
    rerender();
  };
}

function currentMatch() {
  return runMatch(state.seed, botById(state.botA), botById(state.botB));
}

// Rows of the leg on screen, with seat bots resolved for that leg.
function legView(match) {
  const leg = state.leg === 1 ? match.leg1 : match.leg2;
  return {
    leg,
    seatA: botById(leg.seatA),
    seatB: botById(leg.seatB),
    revealed: Math.min(state.step, leg.rows.length),
  };
}

function capBlocks(left) {
  let html = "";
  for (let i = 0; i < 24; i++) html += `<i class="${i < left ? "on" : ""}"></i>`;
  return `<div class="cap-blocks">${html}</div><div class="cap-label">${left} / 24 capacity left</div>`;
}

function fighterCard(seat, bot, score, capacity, row) {
  const color = seat === "A" ? "#22d3ee" : "#fb923c";
  const bid = row ? (seat === "A" ? row.bidA : row.bidB) : null;
  const verdict = row ? (seat === "A" ? row.verdictA : row.verdictB) : null;
  const won = row && row.winner === seat;
  const ticket = !row
    ? `<div class="bid-ticket">sealed bid<br><span class="bid-num">?</span></div>`
    : `<div class="bid-ticket ${won ? "won" : "lost"}">
         ${won ? "✓ WINS +" + row.profit + " pts" : esc(VERDICT_TEXT[verdict] || verdict)}
         <br><span class="bid-num">${bid === null ? "PASS" : bid}</span>
       </div>`;
  return `<section class="fighter seat${seat}">
    <div class="seat-tag">SEAT ${seat}${seat === "A" ? " · TIE PRIORITY" : ""}</div>
    <div class="bot-name">${bot.name}${bot.version.startsWith("v") ? ` <small>${bot.version}</small>` : ""}</div>
    <div class="tagline">${esc(bot.tagline)}</div>
    <div class="scoreboard"><div class="robot">${robotSvg(bot.id, color, 104)}</div>
    <div class="score">${score}<small> PTS</small></div></div>
    ${capBlocks(capacity)}
    ${ticket}
  </section>`;
}

function orderStrip(leg, revealed, selected = revealed - 1) {
  return `<div class="strip-label">LEG ${state.leg} · 30 ORDERS · cyan = seat A won · orange = seat B won · grey = unawarded</div>
  <div class="strip">${leg.rows.map((r, i) => {
    if (i >= revealed) return `<i data-i="${i}">${i + 1}</i>`;
    const cls = r.winner === "A" ? "wonA" : r.winner === "B" ? "wonB" : "none";
    return `<i data-i="${i}" class="${cls}${i === selected ? " now" : ""}">${i + 1}</i>`;
  }).join("")}</div>`;
}

function renderArena() {
  const match = currentMatch();
  const { leg, seatA, seatB, revealed } = legView(match);
  const row = revealed > 0 ? leg.rows[revealed - 1] : null;
  const next = revealed < 30 ? leg.rows[revealed] : null;
  const shown = row || next;
  const scoreA = row ? row.scoreA : 0;
  const scoreB = row ? row.scoreB : 0;
  const capA = row ? row.capacityA : 24;
  const capB = row ? row.capacityB : 24;
  const winnerName = row && row.winner ? botLabel(row.winner === "A" ? seatA : seatB) : null;
  const ruling = !row ? "SEALED BIDS · READY TO REVEAL"
    : !row.winner ? "NO VALID BID · NO AWARD"
    : `<span>${row.bidA ?? "PASS"}–${row.bidB ?? "PASS"}${row.reason === "WON_PRIORITY" ? " TIE" : ""}</span> → <strong class="seat${row.winner}">SEAT ${row.winner} WINS ORDER</strong>`;
  app.innerHTML = `
  <div class="match-meta">
    <span class="leg">LEG ${state.leg} / 2 ${state.leg === 2 ? "· SWAPPED" : ""}</span>
    <span class="seedhash">seed <b>${esc(match.seed)}</b> · log hash <b>${match.hash}</b></span>
    <span class="seedhash">MATCH · ${botLabel(botById(match.botX))} <b>${match.totalX} — ${match.totalY}</b> ${botLabel(botById(match.botY))} · ${match.winner ? botLabel(botById(match.winner)) + " WINS" : "DRAW"}</span>
  </div>
  <div class="showdown">
    ${fighterCard("A", seatA, scoreA, capA, row)}
    <section class="order-card">
      <div class="order-no">ORDER #${shown.index + 1} / 30</div>
      <div class="parcel" aria-hidden="true">${`<svg viewBox="0 0 48 52"><path fill="#facc15" d="M24 1 47 13 24 25 1 13Z"/><path fill="#e69c16" d="M1 16 23 28V51L1 39Z"/><path fill="#b36a16" d="M47 16 26 28V51L47 39Z"/><path fill="#fff3ba" d="M10 8 17 5 40 17V29L34 32V20Z"/></svg>`.repeat(shown.size)}</div>
      <div class="order-size">${shown.size} CAPACITY</div>
      <div class="order-facts">price ceiling <b>${shown.ceiling} pts</b><br>
      cost <b>${orderCost(shown)} pts</b> (3/unit)<br>valid bid <b>${orderCost(shown) + 1}–${shown.ceiling}</b><br>
      <span class="profit">${row?.winner
        ? `bid ${row.winner === "A" ? row.bidA : row.bidB} - cost ${orderCost(row)} = <b>+${row.profit} profit</b>`
        : "profit = bid − cost"}</span></div>
      <div class="verdict">${row
        ? (winnerName ? `✓ ${winnerName} takes it<br>${esc(VERDICT_TEXT[row.reason])}` : "✕ no valid bid — order unawarded")
        : "sealed bids in… step to reveal"}</div>
    </section>
    ${fighterCard("B", seatB, scoreB, capB, row)}
  </div>
  <div class="ruling">${ruling}</div>
  ${orderStrip(leg, revealed)}
  <div class="transport">
    <button class="btn" id="backBtn">◀ STEP BACK</button>
    <button class="btn primary" id="playBtn">${state.playing ? "❚❚ PAUSE" : "▶ PLAY"}</button>
    <button class="btn" id="stepBtn">STEP ▶</button>
    <button class="btn" id="legBtn">${state.leg === 1 ? "LEG 2: SWAP SEATS ⇋" : "◀ BACK TO LEG 1"}</button>
    <span class="pos">${revealed} / 30 revealed · final leg score ${leg.scoreA} — ${leg.scoreB}</span>
  </div>
  ${matchControls()}`;
  bindMatchControls(renderArena);
  document.getElementById("stepBtn").onclick = () => { state.step = Math.min(30, state.step + 1); renderArena(); };
  document.getElementById("backBtn").onclick = () => { state.step = Math.max(0, state.step - 1); renderArena(); };
  document.getElementById("legBtn").onclick = () => { state.leg = state.leg === 1 ? 2 : 1; state.step = 30; renderArena(); };
  document.getElementById("playBtn").onclick = () => state.playing ? (stopPlay(), renderArena()) : startPlay();
  app.querySelectorAll(".strip i").forEach((el) => {
    el.onclick = () => { state.step = Number(el.dataset.i) + 1; renderArena(); };
  });
}

function startPlay() {
  state.playing = true;
  state.timer = setInterval(() => {
    if (state.step < 30) { state.step++; renderArena(); }
    else if (state.leg === 1) { state.leg = 2; state.step = 0; renderArena(); }
    else { stopPlay(); renderArena(); }
  }, 650);
  renderArena();
}
function stopPlay() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function renderReplay() {
  const match = state.imported ? state.imported.log : currentMatch();
  const check = verifyReplayLog(match);
  const leg = state.leg === 1 ? match.leg1 : match.leg2;
  const seatA = botById(leg.seatA); const seatB = botById(leg.seatB);
  const sel = Math.min(Math.max(state.step, 1), 30) - 1;
  const row = leg.rows[sel];
  const start = Math.max(0, Math.min(sel - 2, leg.rows.length - 5));
  app.innerHTML = `<div class="proof"><h1>SEED + BOTS → LOG HASH</h1>
    ${check.ok ? `<span class="verified">✓ VERIFIED<small>Rerun matched hash and totals</small></span>`
      : `<span class="failed">MISMATCH</span>`}</div>
  <div class="replay-head">
    <span>SEED <b>${esc(match.seed)}</b></span>
    <span>LOG HASH <b>${esc(match.hash)}</b></span>
  </div>
  <div class="match-meta"><span class="leg">LEG ${state.leg} / 2 · ${botLabel(seatA)} (A) vs ${botLabel(seatB)} (B)</span><span class="seedhash">${check.ok ? "Recomputed with the same bots · match " + match.totalX + " — " + match.totalY : esc(check.detail)}</span></div>
  <div class="why">Order #${row.index + 1}: ${row.size} capacity, ceiling ${row.ceiling}, cost ${orderCost(row)}.
    ${botLabel(seatA)} bid <b>${row.bidA === null ? "PASS" : row.bidA}</b> (${esc(VERDICT_TEXT[row.verdictA])});
    ${botLabel(seatB)} bid <b>${row.bidB === null ? "PASS" : row.bidB}</b> (${esc(VERDICT_TEXT[row.verdictB])}).
    ${row.winner ? `Winner banks <b>+${row.profit} pts</b> and spends ${row.size} capacity.` : "Nobody banks anything."}
    Score now ${row.scoreA} — ${row.scoreB}, capacity ${row.capacityA} vs ${row.capacityB}.</div>
  ${orderStrip(leg, 30, sel)}
  <div class="transport">
    <button class="btn" id="backBtn">◀ PREV ORDER</button>
    <button class="btn" id="stepBtn">NEXT ORDER ▶</button>
    <button class="btn" id="legBtn">${state.leg === 1 ? "LEG 2: SWAP SEATS ⇋" : "◀ BACK TO LEG 1"}</button>
    <span class="pos">stepping order ${sel + 1} / 30 · click any tile to jump</span>
  </div>
  <div class="log-rows"><table><tr><th class="l">#</th><th>SIZE</th><th>CEILING</th><th>${seatA.name} BID</th><th>${seatB.name} BID</th>
    <th class="l">WINNER · WHY</th><th>PROFIT</th><th>SCORE</th><th>CAPACITY</th></tr>
  ${leg.rows.slice(start, start + 5).map((r) => `<tr class="${r.index === sel ? "sel" : ""}">
    <td class="l">${r.index + 1}</td><td>${r.size}</td><td>${r.ceiling}</td>
    <td>${r.bidA === null ? "pass" : r.bidA}</td><td>${r.bidB === null ? "pass" : r.bidB}</td>
    <td class="l">${r.winner ? botLabel(r.winner === "A" ? seatA : seatB) : "—"} · ${esc(VERDICT_TEXT[r.reason])}</td>
    <td>${r.profit ? "+" + r.profit : "0"}</td><td>${r.scoreA} — ${r.scoreB}</td><td>${r.capacityA} / ${r.capacityB}</td></tr>`).join("")}
  </table></div>`;
  document.getElementById("stepBtn").onclick = () => { state.step = Math.min(30, sel + 2); renderReplay(); };
  document.getElementById("backBtn").onclick = () => { state.step = Math.max(1, sel); renderReplay(); };
  document.getElementById("legBtn").onclick = () => { state.leg = state.leg === 1 ? 2 : 1; renderReplay(); };
  app.querySelectorAll(".strip i").forEach((el) => {
    el.onclick = () => { state.step = Number(el.dataset.i) + 1; renderReplay(); };
  });
}

function renderLeague() {
  const { rows, seedsPerPair } = runRoundRobinLeaderboard();
  const totalMatches = rows.reduce((total, row) => total + row.played, 0) / 2;
  const podiumOrder = [rows[1], rows[0], rows[2]];
  const podiumRank = [2, 1, 3];
  app.innerHTML = `
  <h1 class="league-title"><span>${totalMatches.toLocaleString("en-US")} MATCHES</span> - ${seedsPerPair} SEEDS - BOTH SEAT ORDERS</h1>
  <div class="league-sub">ROUND-ROBIN · ${rows.length} BOTS · ${rows[0].played} MATCHES PER BOT · 3 PTS / WIN · 1 PT / DRAW</div>
  <div class="podium">${podiumOrder.map((r, i) => `
    <section class="step ${podiumRank[i] === 1 ? "first" : ""}">
      <div class="medal">#${podiumRank[i]}</div>
      <div class="robot">${robotSvg(r.bot.id, podiumRank[i] === 1 ? "#facc15" : "#22d3ee", podiumRank[i] === 1 ? 128 : 100)}</div>
      <div class="pname">${r.bot.name}${r.bot.version.startsWith("v") ? ` <small>${r.bot.version}</small>` : ""}</div>
      <div class="ppts">${r.leaguePoints} PTS</div>
      <div class="prec">${r.wins}W · ${r.draws}D · ${r.losses}L · avg ${r.averageScore.toFixed(1)}</div>
    </section>`).join("")}
  </div>
  <table><tr><th class="l">RANK · BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th>
    <th>LEAGUE PTS</th><th>AVG SCORE</th><th class="l">STRATEGY</th></tr>
  ${rows.map((r, i) => `<tr class="${i === 0 ? "sel" : ""}">
    <td class="l"><b>${i + 1}. ${botLabel(r.bot)}</b></td><td>${r.played}</td>
    <td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.leaguePoints}</b></td><td>${r.averageScore.toFixed(1)}</td>
    <td class="l">${esc(r.bot.tagline)}</td></tr>`).join("")}
  </table>`;
}

function renderVersions() {
  const vc = compareBotVersions("taktik-v1", "taktik-v2", ["razor", "balance", "pacer"]);
  const winnerLabel = (role, version, opponent) => role === "version" ? botLabel(version)
    : role === "opponent" ? botLabel(opponent) : role;
  const sample = vc.matchups.flatMap((m) => m.changedOrders.slice(0, 2).map((c) => ({ ...c, opp: m.opponent })));
  const league = runRoundRobinLeaderboard();
  const points = (bot) => league.rows.find((row) => row.bot.id === bot.id).leaguePoints;
  app.innerHTML = `
  <div class="delta-hero">
    <div>
      <div class="fromto">TAKTIK v1 <span class="arrow">→</span> v2</div>
      <div class="sub">${vc.matchups.length} OPPONENTS · SAME ${vc.seeds.length} SEEDS · BOTH SEATS</div>
      <div class="sub">${vc.totalX} → ${vc.totalY} total score</div>
    </div>
    <div>
      <div class="delta">+${vc.delta} PTS</div>
      <div class="changed">${vc.changedCount} ORDERS CHANGED WINNER</div>
    </div>
    <div class="robot">${robotSvg("taktik-v2", "#facc15", 150)}</div>
  </div>
  <div class="league-check">LEAGUE · SAME ${league.seedsPerPair} SEEDS <b>v1 ${points(vc.x)} → v2 ${points(vc.y)} PTS</b></div>
  <table><tr><th class="l">AUDIT · ${vc.seeds.length} SEEDS</th><th>v1 SCORE</th><th>v2 SCORE</th><th>DELTA</th><th>ORDERS CHANGED</th></tr>
  ${vc.matchups.map((m) => `<tr><td class="l"><b>${botLabel(m.opponent)}</b></td>
    <td>${m.scoreX}</td><td><b>${m.scoreY}</b></td>
    <td class="changed">+${m.scoreY - m.scoreX}</td><td>${m.changedOrders.length}</td></tr>`).join("")}
  </table>
  <h2 class="sample-title">Changed orders · sample</h2>
  <div class="samples">${sample.map((c) =>
    `<div><b>${c.opp.name} · #${c.orderIndex + 1}</b> · ${esc(c.seed)} · leg ${c.leg}<br>${c.size} cap / ceiling ${c.ceiling} · bid ${c.bidX === null ? "pass" : c.bidX} → ${c.bidY === null ? "pass" : c.bidY}<br>winner: ${winnerLabel(c.from, vc.x, c.opp)} → <span class="changed">${winnerLabel(c.to, vc.y, c.opp)}</span></div>`
  ).join("")}</div>`;
}

function renderDev() {
  const match = currentMatch();
  app.innerHTML = `<div class="dev-grid">
    <section class="panel">
      <h2>Bot interface</h2>
      <p>A bot is a JavaScript object whose <b>bid(state)</b> receives only the visible
      state and returns an integer bid, or <b>null</b> to pass. Deterministic bots only:
      same state in, same bid out.</p>
      <pre>// state = { order: {size, ceiling}, ordersLeft,
//   capacityLeft, rivalCapacityLeft, seat, history }
export const MyBot = {
  id: "my-bot", name: "MYBOT", version: "1.0",
  tagline: "what it does, in one line",
  bid(state) {
    const cost = state.order.size * 3;
    if (state.capacityLeft &lt; state.order.size) return null;
    return cost + 2; // must be &gt; cost, &lt;= ceiling
  },
};</pre>
      <p>Add it to <b>BUILT_IN_BOTS</b> in <b>game/src/bots.js</b> and it joins the
      arena, replay, leaderboard and version comparison automatically.
      Rules live in <b>game/src/rules.js</b>; seeded orders and the log hash in
      <b>game/src/seeded-orders.js</b>; export/import in <b>game/src/duel-engine.js</b>.</p>
    </section>
    <section class="panel">
      <h2>Duel log JSON export / import</h2>
      <p>Current duel: seed <b>${esc(match.seed)}</b>, hash <b>${match.hash}</b>,
      ${botLabel(botById(match.botX))} ${match.totalX} — ${match.totalY} ${botLabel(botById(match.botY))}.
      Import recomputes the duel from its seed and verifies the hash before trusting it.</p>
      <textarea id="logBox" spellcheck="false">${esc(exportDuelLogJson(match))}</textarea>
      <div class="transport">
        <button class="btn primary" id="exportBtn">EXPORT CURRENT LOG</button>
        <button class="btn" id="importBtn">IMPORT + VERIFY</button>
        <span class="pos" id="importMsg"></span>
      </div>
    </section>
  </div>`;
  document.getElementById("exportBtn").onclick = () => {
    document.getElementById("logBox").value = exportDuelLogJson(currentMatch());
    document.getElementById("importMsg").textContent = "exported: full duel log JSON above";
  };
  document.getElementById("importBtn").onclick = () => {
    const msg = document.getElementById("importMsg");
    try {
      const result = importDuelLogJson(document.getElementById("logBox").value);
      state.imported = result;
      msg.textContent = result.verified
        ? "✓ verified — open REPLAY to step through it"
        : "✕ " + result.detail;
    } catch (err) {
      msg.textContent = "✕ import failed: " + err.message;
    }
  };
}

const RENDERERS = {
  arena: renderArena, replay: renderReplay, league: renderLeague,
  versions: renderVersions, dev: renderDev,
};

function show(screen) {
  stopPlay();
  state.screen = screen;
  document.querySelectorAll("#tabs .tab").forEach((t) =>
    t.classList.toggle("active", t.dataset.screen === screen));
  RENDERERS[screen]();
}
document.querySelectorAll("#tabs .tab").forEach((t) => {
  t.onclick = () => show(t.dataset.screen);
});
show(RENDERERS[state.screen] ? state.screen : "arena");
