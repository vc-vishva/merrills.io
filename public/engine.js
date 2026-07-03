// Nine Men's Morris — shared rules engine.
// Used BOTH in the browser (imported by app.js) and in Node (imported by server.js).
// State is a plain serializable object so it can travel over the network.
//
// Players: 1 = White (human), 2 = Black (opponent bot).
// Board: array of 24 cells, each 0 (empty), 1 (white), or 2 (black).

// Human-readable labels + grid coordinates (col 0..6, row 0..6, row 0 = top).
export const LABELS = [
  "a7", "d7", "g7",            // 0,1,2
  "b6", "d6", "f6",            // 3,4,5
  "c5", "d5", "e5",            // 6,7,8
  "a4", "b4", "c4", "e4", "f4", "g4", // 9..14
  "c3", "d3", "e3",            // 15,16,17
  "b2", "d2", "f2",            // 18,19,20
  "a1", "d1", "g1",            // 21,22,23
];

export const COORDS = [
  [0, 0], [3, 0], [6, 0],
  [1, 1], [3, 1], [5, 1],
  [2, 2], [3, 2], [4, 2],
  [0, 3], [1, 3], [2, 3], [4, 3], [5, 3], [6, 3],
  [2, 4], [3, 4], [4, 4],
  [1, 5], [3, 5], [5, 5],
  [0, 6], [3, 6], [6, 6],
];

// Adjacency: which points connect along a board line (no diagonals).
export const ADJ = [
  [1, 9],           // 0
  [0, 2, 4],        // 1
  [1, 14],          // 2
  [4, 10],          // 3
  [1, 3, 5, 7],     // 4
  [4, 13],          // 5
  [7, 11],          // 6
  [4, 6, 8],        // 7
  [7, 12],          // 8
  [0, 10, 21],      // 9
  [3, 9, 11, 18],   // 10
  [6, 10, 15],      // 11
  [8, 13, 17],      // 12
  [5, 12, 14, 20],  // 13
  [2, 13, 23],      // 14
  [11, 16],         // 15
  [15, 17, 19],     // 16
  [12, 16],         // 17
  [10, 19],         // 18
  [16, 18, 20, 22], // 19
  [13, 19],         // 20
  [9, 22],          // 21
  [19, 21, 23],     // 22
  [14, 22],         // 23
];

// The 16 mills (3-in-a-row lines).
export const MILLS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [9, 10, 11], [12, 13, 14],
  [15, 16, 17], [18, 19, 20], [21, 22, 23],
  [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7],
  [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
];

// Mills that pass through each point (precomputed for speed).
const MILLS_THROUGH = COORDS.map((_, i) => MILLS.filter((m) => m.includes(i)));

export const TOTAL_PIECES = 9;

export function initialState() {
  return {
    board: new Array(24).fill(0),
    placed: { 1: 0, 2: 0 }, // pieces placed so far
    turn: 1,                 // white moves first
    winner: 0,               // 0 = ongoing
  };
}

export function opponent(p) {
  return p === 1 ? 2 : 1;
}

export function countOnBoard(board, p) {
  let n = 0;
  for (const c of board) if (c === p) n++;
  return n;
}

// 'place' while pieces remain to place, else 'fly' if down to 3, else 'move'.
export function phaseFor(state, p) {
  if (state.placed[p] < TOTAL_PIECES) return "place";
  return countOnBoard(state.board, p) === 3 ? "fly" : "move";
}

// Does `board` have a completed mill through `pos` owned by `player`?
function millAt(board, pos, player) {
  return MILLS_THROUGH[pos].some((m) => m.every((i) => board[i] === player));
}

// Opponent pieces that may be removed: those NOT in a mill, unless ALL are in
// mills (then any may be removed) — standard rule.
export function removableTargets(board, byPlayer) {
  const foe = opponent(byPlayer);
  const foePieces = [];
  for (let i = 0; i < 24; i++) if (board[i] === foe) foePieces.push(i);
  const notInMill = foePieces.filter((i) => !millAt(board, i, foe));
  return notInMill.length > 0 ? notInMill : foePieces;
}

// Generate every legal move for `player`. Each move is
// { from: number|null, to: number, remove: number|null }.
// A mill-forming base move is expanded into one move per removal target.
export function generateMoves(state, player) {
  const { board } = state;
  const phase = phaseFor(state, player);
  const bases = []; // { from, to }

  if (phase === "place") {
    for (let to = 0; to < 24; to++) {
      if (board[to] === 0) bases.push({ from: null, to });
    }
  } else if (phase === "fly") {
    for (let from = 0; from < 24; from++) {
      if (board[from] !== player) continue;
      for (let to = 0; to < 24; to++) {
        if (board[to] === 0) bases.push({ from, to });
      }
    }
  } else {
    // move
    for (let from = 0; from < 24; from++) {
      if (board[from] !== player) continue;
      for (const to of ADJ[from]) {
        if (board[to] === 0) bases.push({ from, to });
      }
    }
  }

  const moves = [];
  for (const b of bases) {
    // Simulate the placement/move to test for a mill.
    const nb = board.slice();
    if (b.from !== null) nb[b.from] = 0;
    nb[b.to] = player;
    if (millAt(nb, b.to, player)) {
      const targets = removableTargets(nb, player);
      if (targets.length === 0) {
        moves.push({ from: b.from, to: b.to, remove: null });
      } else {
        for (const t of targets) {
          moves.push({ from: b.from, to: b.to, remove: t });
        }
      }
    } else {
      moves.push({ from: b.from, to: b.to, remove: null });
    }
  }
  return moves;
}

// Apply a move and return a NEW state (does not mutate the input).
export function applyMove(state, move) {
  const board = state.board.slice();
  const placed = { 1: state.placed[1], 2: state.placed[2] };
  const player = state.turn;

  if (move.from !== null && move.from !== undefined) {
    board[move.from] = 0;
  } else {
    placed[player] += 1;
  }
  board[move.to] = player;
  if (move.remove !== null && move.remove !== undefined) {
    board[move.remove] = 0;
  }

  const next = { board, placed, turn: opponent(player), winner: 0 };
  next.winner = computeWinner(next);
  return next;
}

// Returns 0 (ongoing) or the winning player (1|2).
export function computeWinner(state) {
  const toMove = state.turn;
  const foe = opponent(toMove);

  // A player who finished placing but has < 3 pieces loses.
  for (const p of [1, 2]) {
    if (state.placed[p] >= TOTAL_PIECES && countOnBoard(state.board, p) < 3) {
      return opponent(p);
    }
  }
  // The player to move with no legal moves loses.
  if (generateMoves(state, toMove).length === 0) {
    return foe;
  }
  return 0;
}

// Compact, human-readable description of a move (for the LLM prompt + UI log).
export function describeMove(move) {
  const place = move.from === null || move.from === undefined;
  let s = place ? `Place at ${LABELS[move.to]}` : `Move ${LABELS[move.from]}→${LABELS[move.to]}`;
  if (move.remove !== null && move.remove !== undefined) {
    s += `, capture opponent at ${LABELS[move.remove]}`;
  }
  return s;
}

// Compact board rendering for the LLM prompt.
export function boardText(board) {
  const sym = (v) => (v === 0 ? "." : v === 1 ? "W" : "B");
  return board.map((v, i) => `${LABELS[i]}:${sym(v)}`).join(" ");
}
