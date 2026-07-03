import { Agent } from "@mastra/core/agent";
import { groq } from "@ai-sdk/groq";
import { moveGuardrail } from "./guardrail.js";

// The Black opponent, as a Mastra Agent: model + tool + memory + guardrail.
export const opponentAgent = new Agent({
  id: "morris-opponent",
  name: "Morris Opponent (Black)",
  instructions: `You are BLACK in a game of Nine Men's Morris, playing to WIN against the human (White).

Each turn you receive the board and a numbered list under "LEGAL MOVES". Reply with ONLY a compact JSON object: {"index": <number>, "reason": "<one short sentence>"} choosing one move from the list by its number. Never invent a move that isn't in the list.

Move priorities, in order:
1. If a listed move says "capture" (it completes a mill now), almost always take it.
2. Otherwise, block a move that would let White complete a mill next turn.
3. Otherwise, build toward your own mill / a double-mill threat and stay mobile.

You also keep an "Observed Player Profile" in working memory. After seeing White's moves, update it with what you learn about their style so you can exploit it in future games.`,
  // llama-3.1-8b-instant: a plain (non-reasoning) model. We avoid gpt-oss here
  // because its "harmony" channel tokens leak into tool NAMES when the
  // working-memory tool is present (Groq then rejects the call), and we avoid
  // llama-3.3-70b because it malforms function calls. 8b-instant does clean
  // tool calls for our small tool set.
  model: groq("llama-3.1-8b-instant"),
  // Note: the decision agent has NO tools and NO memory on purpose — that keeps
  // its tool-call surface empty so Groq's small models return a clean JSON
  // decision every time. Observational memory is handled separately in the
  // workflow via the Memory API (see mastra/memory.js).
  // Guardrails with Processors:
  inputProcessors: [moveGuardrail],
});
