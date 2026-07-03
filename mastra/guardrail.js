// Guardrails with Processors.
// A Mastra input Processor that runs before the model sees the prompt. This one
// enforces that the turn prompt actually contains a legal-moves list — if a
// malformed request slips through, it aborts the run (a tripwire) so the game
// safely falls back instead of letting the model hallucinate a move.
export const moveGuardrail = {
  id: "morris-move-guardrail",
  name: "Move guardrail",
  description: "Rejects turn prompts that don't include a legal-move list.",
  processInput: async ({ messages, abort }) => {
    // Serialize the whole message payload so the check is robust to however
    // the content is nested (string, parts array, DB message shape, etc.).
    let text = "";
    try {
      text = JSON.stringify(messages);
    } catch {
      text = String(messages);
    }

    if (!/LEGAL MOVES/i.test(text)) {
      // Tripwire: stop the run rather than send an unsafe prompt.
      abort("Guardrail: prompt is missing the legal-moves list.");
    }
    // Safe: pass the messages through unchanged.
    return messages;
  },
};
