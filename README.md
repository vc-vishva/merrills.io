# Nine Men's Morris — with LLM bots 🎯

A web version of Nine Men's Morris where you (White) play against an **LLM opponent**,
and an **LLM helper** can suggest and play your moves for you.

- **Rules enforced locally** — the JS engine generates every legal move, so bots can
  never cheat or make illegal moves.
- **Bots powered by Groq** — the server sends the current board + the list of *legal*
  moves to a Groq model, which only picks one (with a one-line reason). A built-in
  heuristic takes over if the LLM is unavailable, so the game always keeps playing.

## Run locally

```bash
cd nine-mens-morris
npm install

# add your free Groq key (https://console.groq.com/keys)
echo "GROQ_API_KEY=gsk_your-key-here" > .env
echo "GROQ_MODEL=llama-3.1-8b-instant" >> .env

npm start
# open http://localhost:3000
```

## How to play

- **Placing phase:** click any empty point to place one of your 9 pieces.
- **Moving phase:** click one of your pieces (legal targets ring green), then click a
  connected empty point. With only 3 pieces left you can "fly" anywhere.
- **Mills:** line up 3 of your pieces → you remove one enemy piece (click a red ring).
- **Win:** reduce the opponent to 2 pieces, or leave them with no legal move.

### The helper bot
- Click **💡 Ask helper** — it highlights the move it recommends (yellow ring; red if it
  captures) and explains why.
- Click **▶ Play helper move** to accept it, or just make your own move to ignore it.

## Built with Mastra 🧩

The Black opponent's turn runs entirely through a **Mastra** pipeline. Each concept
from the Mastra course is demonstrated by a specific file:

| Mastra concept | Where it lives | What it does |
|---|---|---|
| **Create an Agent** | `mastra/agent.js` | `opponentAgent` — a Groq-backed Agent that picks Black's move |
| **Build a Workflow** / **Agents in Workflows** | `mastra/workflow.js` | `botTurnWorkflow`: `prepare → decide → validate → remember` (the agent runs inside the `decide` step) |
| **How Memory Works** / **Observational Memory** | `mastra/memory.js` | Per-player working memory that keeps an "Observed Player Profile" across turns and games |
| **Guardrails with Processors** | `mastra/guardrail.js` | An input processor that trips a wire if the prompt is missing its legal-move list |
| **Mastra instance / wiring** | `mastra/index.js` | Registers the agent + workflow with `LibSQLStore` storage and a Pino logger |
| **Deploy to platform** | `render.yaml` | Deployment config |

Flow per opponent move: `server.js` `POST /api/move` → `runBotTurn()` → `botTurnWorkflow`
→ agent decides an index → guardrail/validation → observation persisted to memory.
A local heuristic fallback (`server.js`) guarantees the game never stalls.

You can also inspect what the agent has learned about you at `GET /api/observation`.

## Project structure

```
nine-mens-morris/
├── server.js            # Express server + POST /api/move → Mastra bot turn
├── render.yaml          # Deploy config
├── package.json
├── mastra/              # ── Mastra layer (the proof) ──
│   ├── index.js         # Mastra instance: registers agent + workflow + storage
│   ├── agent.js         # opponentAgent (Create an Agent)
│   ├── workflow.js      # botTurnWorkflow (Agents in Workflows)
│   ├── memory.js        # Observational Memory (player profile)
│   └── guardrail.js     # Guardrails with Processors
└── public/
    ├── engine.js        # Shared rules engine (used by server AND browser)
    ├── index.html
    ├── style.css
    ├── ai.js            # Client-side bot request helper
    └── app.js           # Board rendering + interaction + helper flow
```

## Notes
- The bots use `llama-3.1-8b-instant` — fast, cheap on Groq's free tier, and reliable
  at picking a move index as JSON. (Reasoning models like `gpt-oss` return empty
  content here; tool-calling models mis-format calls — plain JSON on 8b-instant is the
  sweet spot.)
- Groq's free tier is rate-limited; if a bot move is slow or falls back to the
  heuristic, it's just the quota — the game continues normally.
