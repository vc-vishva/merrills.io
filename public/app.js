import {
  initialState,
  generateMoves,
  applyMove,
  ADJ,
  COORDS,
  LABELS,
  describeMove,
  phaseFor,
  countOnBoard,
} from "./engine.js";
import { bestMove, explain } from "./ai.js";

const HUMAN = 1; // white
const BOT = 2; // black

// pixel mapping (viewBox 0..100): grid 0..6 -> 10..90
const px = (c) => 10 + c * 13.333;
const pts = COORDS.map(([c, r]) => [px(c), px(r)]);

const svg = document.getElementById("board");
const statusEl = document.getElementById("status");
const logEl = document.getElementById("log");
const btnHelper = document.getElementById("btn-helper");
const btnPlayHelper = document.getElementById("btn-play-helper");
const btnNew = document.getElementById("btn-new");
const statWhite = document.getElementById("stat-white");
const statBlack = document.getElementById("stat-black");
const cardWhite = document.getElementById("card-white");
const cardBlack = document.getElementById("card-black");

let state;
let mode = "idle"; // idle | selectTarget | removing | busy
let selectedFrom = null;
let pendingTo = null;
let removalOptions = [];
let suggestion = null;

const DEFS = `
  <defs>
    <radialGradient id="wp" cx="35%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="55%" stop-color="#f2e8cf"/>
      <stop offset="100%" stop-color="#c4b487"/>
    </radialGradient>
    <radialGradient id="bp" cx="35%" cy="30%" r="80%">
      <stop offset="0%" stop-color="#5b616e"/>
      <stop offset="55%" stop-color="#2b2f38"/>
      <stop offset="100%" stop-color="#0c0e13"/>
    </radialGradient>
    <filter id="sh" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="0.7" stdDeviation="0.7" flood-color="#000" flood-opacity="0.45"/>
    </filter>
  </defs>`;

function newGame() {
  state = initialState();
  mode = "idle";
  selectedFrom = null;
  pendingTo = null;
  removalOptions = [];
  suggestion = null;
  logEl.innerHTML = "";
  render();
  updateStatus("Your turn — click a glowing point to place a piece.");
}

function boardLines() {
  const seen = new Set();
  let s = "";
  for (let i = 0; i < 24; i++) {
    for (const j of ADJ[i]) {
      const key = i < j ? `${i}-${j}` : `${j}-${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[j];
      s += `<line class="line" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    }
  }
  return s;
}

function legalSet() {
  const set = new Set();
  if (mode === "idle" && state.turn === HUMAN && !state.winner) {
    // During placing, EVERY empty point is legal — highlighting them all just
    // floods the board with green. So only highlight in the movement phase
    // (where it usefully marks which of your pieces can move).
    if (phaseFor(state, HUMAN) !== "place") {
      generateMoves(state, HUMAN).forEach((m) => set.add(m.from));
    }
  } else if (mode === "selectTarget") {
    generateMoves(state, HUMAN)
      .filter((m) => m.from === selectedFrom)
      .forEach((m) => set.add(m.to));
  }
  return set;
}

function render() {
  const legal = legalSet();
  let halos = "";
  let pieces = "";
  let hits = "";

  for (let i = 0; i < 24; i++) {
    const [x, y] = pts[i];
    const v = state.board[i];

    // base point
    if (v === HUMAN) {
      pieces += `<circle class="point" cx="${x}" cy="${y}" r="4.4" fill="url(#wp)" filter="url(#sh)"/>`;
    } else if (v === BOT) {
      pieces += `<circle class="point" cx="${x}" cy="${y}" r="4.4" fill="url(#bp)" filter="url(#sh)"/>`;
    } else {
      pieces += `<circle class="point empty" cx="${x}" cy="${y}" r="2" />`;
    }

    // highlight rings
    if (mode === "removing" && removalOptions.includes(i)) halos += halo(x, y, "remove", true);
    if (mode === "selectTarget" && i === selectedFrom) halos += halo(x, y, "selected", false);
    if ((mode === "idle" || mode === "selectTarget") && legal.has(i)) halos += halo(x, y, "legal", true);
    if (suggestion) {
      if (i === suggestion.to) halos += halo(x, y, "suggest", true);
      if (i === suggestion.from) halos += halo(x, y, "selected", false);
      if (i === suggestion.remove) halos += halo(x, y, "remove", true);
    }

    // transparent larger hit area for easy clicking
    hits += `<circle class="node-hit" data-idx="${i}" cx="${x}" cy="${y}" r="6" fill="transparent"/>`;
  }

  svg.innerHTML = DEFS + boardLines() + halos + pieces + hits;
  svg.querySelectorAll(".node-hit").forEach((c) =>
    c.addEventListener("click", () => onPointClick(Number(c.dataset.idx))),
  );

  // player cards
  statWhite.textContent = `${9 - state.placed[1]} to place · ${countOnBoard(state.board, 1)} on board`;
  statBlack.textContent = `${9 - state.placed[2]} to place · ${countOnBoard(state.board, 2)} on board`;
  cardWhite.classList.toggle("active", state.turn === HUMAN && !state.winner);
  cardBlack.classList.toggle("active", state.turn === BOT && !state.winner);

  const humanTurn = state.turn === HUMAN && !state.winner && mode !== "busy";
  btnHelper.disabled = !humanTurn || !!suggestion;
  btnPlayHelper.disabled = !suggestion;
}

function halo(x, y, kind, pulse) {
  return `<circle class="halo ${kind}${pulse ? " pulse" : ""}" cx="${x}" cy="${y}" r="6"/>`;
}

// ---- interaction ----
function onPointClick(i) {
  if (suggestion) { suggestion = null; render(); }

  if (mode === "removing") {
    if (!removalOptions.includes(i)) return;
    commitMove({ from: pendingTo.from, to: pendingTo.to, remove: i });
    return;
  }
  if (state.turn !== HUMAN || mode === "busy" || state.winner) return;

  const phase = phaseFor(state, HUMAN);
  const moves = generateMoves(state, HUMAN);

  if (mode === "idle" && phase === "place") {
    if (state.board[i] !== 0) return;
    const options = moves.filter((m) => m.to === i);
    if (options.length) handleChosen({ from: null, to: i }, options);
    return;
  }
  if (mode === "idle") {
    if (!moves.some((m) => m.from === i)) return;
    selectedFrom = i;
    mode = "selectTarget";
    render();
    updateStatus(`Selected ${LABELS[i]} — click a glowing point to move there.`);
    return;
  }
  if (mode === "selectTarget") {
    if (i === selectedFrom) { selectedFrom = null; mode = "idle"; render(); updateStatus("Your turn."); return; }
    const options = moves.filter((m) => m.from === selectedFrom && m.to === i);
    if (options.length) handleChosen({ from: selectedFrom, to: i }, options);
  }
}

function handleChosen(base, options) {
  const millOpts = options.filter((m) => m.remove !== null && m.remove !== undefined);
  if (millOpts.length) {
    pendingTo = base;
    removalOptions = millOpts.map((m) => m.remove);
    mode = "removing";
    render();
    updateStatus("Mill formed! Click a red-ringed enemy piece to capture it.");
  } else {
    commitMove({ from: base.from, to: base.to, remove: null });
  }
}

function commitMove(move) {
  logMove(HUMAN, move, null, null);
  state = applyMove(state, move);
  selectedFrom = null; pendingTo = null; removalOptions = []; suggestion = null;
  mode = "idle";
  render();
  if (state.winner) return endGame();
  mode = "busy";
  updateStatus("Opponent is thinking…", "busy");
  render();
  setTimeout(botMove, 400);
}

// ---- opponent (LLM via server) ----
async function botMove() {
  try {
    const res = await fetch("/api/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, role: "opponent" }),
    });
    const data = await res.json();
    if (!data || data.gameOver || !data.move) { state.winner = HUMAN; return endGame(); }
    logMove(BOT, data.move, data.reason, data.source);
    state = applyMove(state, data.move);
  } catch {
    updateStatus("Couldn't reach the opponent bot. Start a new game.", "lose");
    return;
  }
  mode = "idle";
  render();
  if (state.winner) return endGame();
  updateStatus("Your turn.");
}

// ---- helper (strong local minimax) ----
function askHelper() {
  if (state.turn !== HUMAN || state.winner) return;
  updateStatus("Helper is calculating the best move…", "busy");
  btnHelper.disabled = true;
  // defer so the "thinking" status paints before the (brief) search blocks
  setTimeout(() => {
    const result = bestMove(state, { maxDepth: 8, timeMs: 900 });
    if (!result || !result.move) { updateStatus("No move available."); return; }
    suggestion = { ...result.move, reason: explain(state, result) };
    render();
    updateStatus(`Helper suggests: ${describeMove(result.move)}. ${suggestion.reason}`);
  }, 30);
}

function playHelper() {
  if (!suggestion) return;
  const move = { from: suggestion.from, to: suggestion.to, remove: suggestion.remove };
  const reason = suggestion.reason;
  suggestion = null;
  // log with helper reason
  logMove(HUMAN, move, reason, "helper");
  state = applyMove(state, move);
  selectedFrom = null; pendingTo = null; removalOptions = [];
  mode = "idle";
  render();
  if (state.winner) return endGame();
  mode = "busy";
  updateStatus("Opponent is thinking…", "busy");
  render();
  setTimeout(botMove, 400);
}

// ---- ui helpers ----
function updateStatus(msg, kind = "") {
  statusEl.className = "status " + kind;
  statusEl.textContent = msg;
}
function logMove(player, move, reason, source) {
  const li = document.createElement("li");
  li.className = player === HUMAN ? "w" : "b";
  const who = player === HUMAN ? "You" : "Bot";
  li.innerHTML =
    `<span class="who">${who}:</span> ${describeMove(move)}` +
    (source ? ` <span class="src">[${source}]</span>` : "") +
    (reason ? `<span class="reason">${escapeHtml(reason)}</span>` : "");
  logEl.prepend(li);
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function endGame() {
  mode = "idle"; suggestion = null;
  render();
  const won = state.winner === HUMAN;
  updateStatus(won ? "🏆 You win! Well played." : "💀 The opponent wins. Try again!", won ? "win" : "lose");
}

btnHelper.addEventListener("click", askHelper);
btnPlayHelper.addEventListener("click", playHelper);
btnNew.addEventListener("click", newGame);
newGame();
