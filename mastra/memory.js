import { Memory } from "@mastra/memory";
import { LibSQLStore } from "@mastra/libsql";
import { COORDS, countOnBoard } from "../public/engine.js";

// How Memory Works + Observational Memory.
// - lastMessages: short-term recall of the current match's moves.
// - workingMemory (scope: 'resource'): a persistent "Observed Player Profile"
//   the agent keeps updating with what it OBSERVES about how you play. Because
//   the scope is per-resource (the human player), these observations carry over
//   into future games so the opponent can adapt to you.
export const playerMemory = new Memory({
  storage: new LibSQLStore({
    id: "game-memory",
    url: "file:./game.db",
  }),
  options: {
    // Raw message-history replay is disabled: Groq's llama-3.1-8b rejects the
    // `reasoning` field that gets stored on replayed assistant messages. The
    // persistent working-memory profile below is what carries knowledge across
    // turns and games, so we don't need full transcript replay here.
    lastMessages: false,
    workingMemory: {
      enabled: true,
      scope: "resource",
      template: `# Observed Player Profile
- **Playing style** (aggressive / defensive / balanced):
- **Favors mills on** (left / right / center / top / bottom):
- **Reacts to threats?** (blocks well / misses blocks):
- **Record** (your wins vs losses observed):
- **Notes to exploit next game**:
`,
    },
  },
});

// Observational Memory (written programmatically, not via a flaky model tool).
// After each of the human's moves we OBSERVE their play and persist it to the
// working memory for the resource (the player), so it carries across turns and
// games. Everything is wrapped so a memory hiccup never breaks the game.
export async function recordObservation(resource, state) {
  const threadId = `obs-${resource}`;
  try {
    const existing = await playerMemory.getThreadById({ threadId }).catch(() => null);
    if (!existing) {
      await playerMemory.createThread({ threadId, resourceId: resource, title: "Player observations" });
    }
    const b = state.board;
    let left = 0, right = 0, center = 0;
    for (let i = 0; i < 24; i++) {
      if (b[i] === 1) {
        const col = COORDS[i][0];
        if (col < 3) left++;
        else if (col > 3) right++;
        else center++;
      }
    }
    const side = left > right ? "left" : right > left ? "right" : "center/balanced";
    const style = center >= Math.max(left, right) ? "controls the center" : "plays the wings";
    const profile = `# Observed Player Profile (White)
- Pieces on board: ${countOnBoard(b, 1)}
- Side preference: ${side} (left=${left}, center=${center}, right=${right})
- Tendency: ${style}
- Updated after White's latest move.`;

    await playerMemory.updateWorkingMemory({ threadId, resourceId: resource, workingMemory: profile });
    return { side, style, profile };
  } catch {
    return null; // never block gameplay on a memory error
  }
}

export async function getObservations(resource) {
  try {
    return await playerMemory.getWorkingMemory({ threadId: `obs-${resource}`, resourceId: resource });
  } catch {
    return null;
  }
}
