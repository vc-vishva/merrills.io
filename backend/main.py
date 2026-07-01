"""FastAPI backend for the AI chatbot.

Exposes:
    GET  /health       -> service + Ollama status
    POST /api/chat     -> streamed chat completion (Server-Sent Events)

The frontend sends the full conversation history each request so the model
has multi-turn context. Responses are streamed token-by-token.
"""
from __future__ import annotations

import os
from typing import Literal

from dotenv import load_dotenv

# Load .env before importing modules that read env vars at import time.
load_dotenv()

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import StreamingResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

import ollama_client  # noqa: E402

app = FastAPI(title="AI Chatbot API", version="1.0.0")

_origins = os.getenv(
    "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in _origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# A friendly default persona; adjust to taste.
SYSTEM_PROMPT = (
    "You are a helpful, friendly AI assistant. "
    "Answer clearly and concisely. Use markdown when it improves readability."
)


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    messages: list[Message] = Field(..., min_length=1, max_length=100)


@app.get("/health")
async def health() -> dict:
    """Report backend status and whether Ollama is reachable."""
    ollama_ok = await ollama_client.is_healthy()
    return {
        "status": "ok",
        "ollama": "up" if ollama_ok else "down",
        "model": ollama_client.OLLAMA_MODEL,
    }


@app.post("/api/chat")
async def chat(req: ChatRequest) -> StreamingResponse:
    """Stream an assistant reply for the given conversation."""
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages += [{"role": m.role, "content": m.content} for m in req.messages]

    async def event_stream():
        try:
            async for token in ollama_client.stream_chat(messages):
                yield token
        except Exception as exc:  # noqa: BLE001 - surface a clean error to the client
            yield f"\n\n[Error: could not reach the model — {exc}]"

    # text/plain streaming keeps the frontend logic simple (read chunks as they arrive).
    return StreamingResponse(event_stream(), media_type="text/plain; charset=utf-8")


@app.get("/")
async def root() -> dict:
    return {"message": "AI Chatbot API. See /docs for interactive documentation."}
