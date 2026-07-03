// Strong search AI for the HELPER — negamax with alpha-beta pruning,
// iterative deepening, and a time budget. Plays well enough to reliably beat
// the (weaker) LLM opponent. Pure functions over the shared engine.
import {
  generateMoves,
  applyMove,
  MILLS,
  countOnBoard,
  opponent,
  TOTAL_PIECES,
} from "./engine.js";

const WIN = 1_000_000;

function countMills(board, p) {
  let n = 0;
  for (const m of MILLS) if (m[0] !== undefined && board[m[0]] === p && board[m[1]] === p && board[m[2]] === p) n++;
  return n;
}

// Lines with exactly 2 of `p` and 1 empty — a mill threat.
function countTwos(board, p) {
  let n = 0;
  for (const m of MILLS) {
    let c = 0, e = 0;
    for (const i of m) {
      if (board[i] === p) c++;
      else if (board[i] === 0) e++;
    }
    if (c === 2 && e === 1) n++;
  }
  return n;
}

// Total fighting material = pieces on board + pieces still to place.
function material(state, p) {
  return countOnBoard(state.board, p) + (TOTAL_PIECES - state.placed[p]);
}

// Static evaluation from `p`'s perspective (higher = better for p).
function evaluate(state, p) {
  const o = opponent(p);
  const b = state.board;
  let s = 0;
  s += 20 * (material(state, p) - material(state, o));
  s += 7 * (countMills(b, p) - countMills(b, o));
  s += 3 * (countTwos(b, p) - countTwos(b, o));
  // Mobility matters more in the movement phase.
  const mp = generateMoves(state, p).length;
  const mo = generateMoves(state, o).length;
  s += 1 * (mp - mo);
  return s;
}

// Order moves so captures are tried first (better alpha-beta pruning).
function ordered(moves) {
  return moves.slice().sort((a, b) => {
    const ca = a.remove !== null && a.remove !== undefined ? 1 : 0;
    const cb = b.remove !== null && b.remove !== undefined ? 1 : 0;
    return cb - ca;
  });
}

let nodes = 0;
let deadline = 0;

function negamax(state, depth, alpha, beta) {
  if (state.winner) {
    // The side to move either just won (rare) or has lost.
    return state.winner === state.turn ? WIN - (100 - depth) : -(WIN - (100 - depth));
  }
  if (depth === 0) return evaluate(state, state.turn);

  const moves = ordered(generateMoves(state, state.turn));
  let best = -Infinity;
  for (let i = 0; i < moves.length; i++) {
    const child = applyMove(state, moves[i]);
    const v = -negamax(child, depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
    nodes++;
    if ((nodes & 2047) === 0 && Date.now() > deadline) break;
  }
  return best;
}

/**
 * Find the strongest move for the side to move.
 * @returns { move, score, depth } or null if no legal move.
 */
export function bestMove(state, { maxDepth = 8, timeMs = 900 } = {}) {
  const player = state.turn;
  const rootMoves = ordered(generateMoves(state, player));
  if (rootMoves.length === 0) return null;

  nodes = 0;
  deadline = Date.now() + timeMs;

  let best = rootMoves[0];
  let bestScore = -Infinity;
  let reachedDepth = 0;

  for (let d = 1; d <= maxDepth; d++) {
    let curBest = null;
    let curScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;
    let aborted = false;

    for (const m of rootMoves) {
      const child = applyMove(state, m);
      const v = -negamax(child, d - 1, -beta, -alpha);
      if (Date.now() > deadline) { aborted = true; break; }
      if (v > curScore) { curScore = v; curBest = m; }
      if (v > alpha) alpha = v;
    }

    if (curBest && !aborted) {
      best = curBest;
      bestScore = curScore;
      reachedDepth = d;
      // Put the current best first next iteration for better pruning.
      rootMoves.splice(rootMoves.indexOf(curBest), 1);
      rootMoves.unshift(curBest);
    }
    if (aborted || Date.now() > deadline) break;
    if (bestScore >= WIN - 200) break; // forced win found
  }

  return { move: best, score: bestScore, depth: reachedDepth };
}

// A short human explanation for the chosen move.
export function explain(state, result) {
  const m = result.move;
  if (m.remove !== null && m.remove !== undefined) {
    return `Completes a mill and captures a piece — strongest line (searched ${result.depth} moves deep).`;
  }
  if (result.score >= WIN - 200) return "This forces a win — take it!";
  if (result.score <= -(WIN - 200)) return "Best defence in a losing position.";
  return `Best move found by ${result.depth}-move-deep search.`;
}
