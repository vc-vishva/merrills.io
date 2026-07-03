import { createWorkflow, createStep } from "@mastra/core/workflows";
import { z } from "zod";
import { generateMoves, describeMove, boardText, phaseFor, countOnBoard } from "../public/engine.js";
import { opponentAgent } from "./agent.js";
import { recordObservation } from "./memory.js";

// A three-step "bot turn" workflow:
//   prepare  → compute the legal moves + a prompt
//   decide   → run the OPPONENT AGENT to pick one (Agents in Workflows)
//   validate → guardrail: ensure the pick is legal, else pick a safe fallback
//
// Schemas use z.any() for the rich game objects to keep the demo readable.

const prepare = createStep({
  id: "prepare",
  inputSchema: z.object({ state: z.any(), resource: z.string() }),
  outputSchema: z.object({
    state: z.any(),
    moves: z.any(),
    prompt: z.string(),
    resource: z.string(),
  }),
  execute: async ({ inputData }) => {
    const { state, resource } = inputData;
    const moves = generateMoves(state, state.turn);
    const list = moves.map((m, i) => `${i}: ${describeMove(m)}`).join("\n");
    const prompt = `Board (empty=".", W=white/you-oppose, B=black/you):
${boardText(state.board)}
Pieces on board — W:${countOnBoard(state.board, 1)} B:${countOnBoard(state.board, 2)}. Phase: ${phaseFor(state, state.turn)}.

LEGAL MOVES (choose one by its number):
${list}

Call choose-move with the best index and a short reason.`;
    return { state, moves, prompt, resource };
  },
});

const decide = createStep({
  id: "decide",
  inputSchema: z.object({ state: z.any(), moves: z.any(), prompt: z.string(), resource: z.string() }),
  outputSchema: z.object({ state: z.any(), moves: z.any(), index: z.number(), reason: z.string() }),
  execute: async ({ inputData }) => {
    const { state, moves, prompt, resource } = inputData;
    let index = -1;
    let reason = "";
    try {
      const res = await opponentAgent.generate(prompt, { maxSteps: 1 });
      const text = res?.text ?? "";
      // The agent replies with a flat JSON object like {"index":2,"reason":"..."}.
      const m = text.match(/\{[^{}]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        index = Number(parsed.index);
        reason = String(parsed.reason ?? "").slice(0, 160);
      }
    } catch (err) {
      // Guardrail tripwire or model error — leave index -1 for the validate step.
      reason = `Agent unavailable (${err?.message ?? "error"}).`;
    }
    return { state, moves, index: Number.isInteger(index) ? index : -1, reason, resource };
  },
});

const validate = createStep({
  id: "validate",
  inputSchema: z.object({ state: z.any(), moves: z.any(), index: z.number(), reason: z.string(), resource: z.string() }),
  outputSchema: z.object({ move: z.any(), reason: z.string(), source: z.string(), state: z.any(), resource: z.string() }),
  execute: async ({ inputData }) => {
    const { moves, index, reason, state, resource } = inputData;
    if (Number.isInteger(index) && index >= 0 && index < moves.length) {
      return { move: moves[index], reason, source: "mastra-agent", state, resource };
    }
    // Guardrail fallback: prefer a capture, else the first legal move.
    const capture = moves.find((m) => m.remove !== null && m.remove !== undefined);
    const move = capture ?? moves[0];
    return { move, reason: "Fallback: agent choice was invalid, used safe heuristic.", source: "fallback", state, resource };
  },
});

// Observational Memory step: persist what we learned about the human's play.
const remember = createStep({
  id: "remember",
  inputSchema: z.object({ move: z.any(), reason: z.string(), source: z.string(), state: z.any(), resource: z.string() }),
  outputSchema: z.object({ move: z.any(), reason: z.string(), source: z.string(), observation: z.any() }),
  execute: async ({ inputData }) => {
    const { move, reason, source, state, resource } = inputData;
    const observation = await recordObservation(resource, state);
    return { move, reason, source, observation };
  },
});

export const botTurnWorkflow = createWorkflow({
  id: "bot-turn",
  inputSchema: z.object({ state: z.any(), resource: z.string() }),
  outputSchema: z.object({ move: z.any(), reason: z.string(), source: z.string(), observation: z.any() }),
})
  .then(prepare)
  .then(decide)
  .then(validate)
  .then(remember)
  .commit();
