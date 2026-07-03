// Nine Men's Morris — backend.
// Serves the static UI and exposes POST /api/move, which asks a Groq LLM to
// choose among the LEGAL moves the engine generates. The LLM only picks an
// index, so it can never make an illegal move; a heuristic fallback covers any
// bad/failed LLM response.
import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateMoves,
  describeMove,
  boardText,
  phaseFor,
  countOnBoard,
} from "./public/engine.js";
// Mastra layer: the opponent turn runs through a Mastra workflow
// (agent + guardrail + observational memory). See mastra/*.js.
import { runBotTurn } from "./mastra/index.js";
import { getObservations } from "./mastra/memory.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

// Heuristic used both as a fallback and to bias the LLM's choices:
// prefer capturing (mill), else a move that blocks an opponent's imminent mill,
// else a random legal move.
function heuristicPick(state, moves, player) {
  const capture = moves.find((m) => m.remove !== null && m.remove !== undefined);
  if (capture) return moves.indexOf(capture);

  // Block: find an empty point that would complete an opponent mill, and prefer
  // a move that occupies it.
  const foe = player === 1 ? 2 : 1;
  const foeMoves = generateMoves({ ...state, turn: foe }, foe);
  const threats = new Set(
    foeMoves.filter((m) => m.remove !== null && m.remove !== undefined).map((m) => m.to),
  );
  if (threats.size) {
    const block = moves.find((m) => threats.has(m.to));
    if (block) return moves.indexOf(block);
  }
  // Otherwise a stable "random-ish" pick (index based on move count) — avoids
  // needing Math.random and stays deterministic per position.
  return moves.length > 1 ? 1 % moves.length : 0;
}

async function askGroq(state, moves, player, role) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null; // no key -> caller falls back to heuristic

  const persona =
    role === "helper"
      ? "You are the player's HELPER. Choose the strongest move to help WHITE (W) win."
      : "You are the OPPONENT. Choose the strongest move to help BLACK (B) win.";
  const me = player === 1 ? "W (White)" : "B (Black)";

  const list = moves
    .map((m, i) => `${i}: ${describeMove(m)}`)
    .join("\n");

  const prompt = `You are playing Nine Men's Morris. ${persona}
You are playing as ${me}. It is your turn (phase: ${phaseFor(state, player)}).

Board (empty=".", W=white, B=black):
${boardText(state.board)}
Pieces on board — W:${countOnBoard(state.board, 1)} B:${countOnBoard(state.board, 2)}.

Strategy priorities (in order):
1. If any listed move says "capture" (it completes a mill NOW), almost always choose one of those.
2. Otherwise, block a move that would let the opponent complete a mill next turn.
3. Otherwise, build toward your own mill or a double-mill threat, and keep your pieces mobile.

Choose ONE move by its number from this list of LEGAL moves:
${list}

Respond with ONLY compact JSON: {"index": <number>, "reason": "<one short sentence>"}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        max_tokens: 512,
        // NOTE: no strict json_object mode — gpt-oss is a reasoning model and
        // emits prose around the JSON, which strict mode rejects. We parse the
        // JSON object out of the text instead.
        messages: [{ role: "user", content: prompt }],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      console.warn("[groq] non-200:", res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    // Extract the first {...} JSON object from the (possibly prose-wrapped) reply.
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) {
      console.warn("[groq] no JSON in reply:", content.slice(0, 120));
      return null;
    }
    const parsed = JSON.parse(match[0]);
    const idx = Number(parsed.index);
    if (Number.isInteger(idx) && idx >= 0 && idx < moves.length) {
      return { index: idx, reason: String(parsed.reason || "").slice(0, 200) };
    }
    console.warn("[groq] index out of range:", parsed);
    return null;
  } catch (err) {
    console.warn("[groq] error:", err?.message);
    return null;
  }
}

app.post("/api/move", async (req, res) => {
  const { state, role } = req.body || {};
  if (!state || !Array.isArray(state.board)) {
    return res.status(400).json({ error: "Invalid state" });
  }
  const player = state.turn;
  const moves = generateMoves(state, player);
  if (moves.length === 0) {
    return res.json({ move: null, gameOver: true, reason: "No legal moves." });
  }

  // Opponent moves run through the Mastra bot-turn workflow.
  if (role === "opponent") {
    try {
      const out = await runBotTurn(state, "human");
      if (out && out.move) {
        return res.json({ move: out.move, reason: out.reason, source: out.source });
      }
    } catch (err) {
      console.warn("[mastra] workflow error:", err?.message);
    }
  }

  // Fallback path (also used for any non-opponent role): direct Groq call, then heuristic.
  const llm = await askGroq(state, moves, player, role);
  if (llm) {
    return res.json({ move: moves[llm.index], reason: llm.reason, source: "llm" });
  }
  const idx = heuristicPick(state, moves, player);
  return res.json({
    move: moves[idx],
    reason: "Chosen by the built-in heuristic.",
    source: "heuristic",
  });
});

// Demo endpoint: what the agent has OBSERVED about the human player.
app.get("/api/observation", async (_req, res) => {
  const obs = await getObservations("human");
  res.json({ observation: obs || "No observations yet — play a few moves." });
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, model: MODEL, hasKey: !!process.env.GROQ_API_KEY });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Nine Men's Morris running on http://localhost:${PORT}`);
  console.log(`Model: ${MODEL} | Groq key: ${process.env.GROQ_API_KEY ? "set" : "MISSING"}`);
});
