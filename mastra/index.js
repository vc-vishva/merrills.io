import { Mastra } from "@mastra/core";
import { LibSQLStore } from "@mastra/libsql";
import { PinoLogger } from "@mastra/loggers";
import { opponentAgent } from "./agent.js";
import { botTurnWorkflow } from "./workflow.js";

// The Mastra instance ties together the agent, the workflow, storage, and
// logging. Registering both the agent and the workflow also makes them visible
// and runnable in Mastra Studio.
export const mastra = new Mastra({
  agents: { opponentAgent },
  workflows: { botTurnWorkflow },
  storage: new LibSQLStore({ id: "mastra-storage", url: "file:./game.db" }),
  logger: new PinoLogger({ name: "Morris", level: "warn" }),
});

// Convenience: run the bot-turn workflow once and return the chosen move.
export async function runBotTurn(state, resource = "human") {
  const run = await mastra.getWorkflow("botTurnWorkflow").createRun();
  const result = await run.start({ inputData: { state, resource } });
  if (result.status === "success") return result.result;
  return null;
}
