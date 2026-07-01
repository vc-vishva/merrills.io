"""Thin async client for the Ollama chat API.

Ollama exposes a local HTTP server (default http://localhost:11434).
We use the /api/chat endpoint with streaming enabled so tokens can be
forwarded to the frontend as they are generated.
"""
from __future__ import annotations

import json
import os
from typing import AsyncGenerator

import httpx

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")

# Ollama can be slow to load a model on the first request, so give it room.
_REQUEST_TIMEOUT = httpx.Timeout(300.0, connect=10.0)


async def stream_chat(messages: list[dict]) -> AsyncGenerator[str, None]:
    """Stream assistant response tokens for a list of chat messages.

    Args:
        messages: OpenAI-style list of {"role": ..., "content": ...} dicts.

    Yields:
        Response text chunks as they arrive from the model.

    Raises:
        httpx.HTTPError: if Ollama is unreachable or returns an error.
    """
    payload = {
        "model": OLLAMA_MODEL,
        "messages": messages,
        "stream": True,
    }

    async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT) as client:
        async with client.stream(
            "POST", f"{OLLAMA_URL}/api/chat", json=payload
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                # Each line is a standalone JSON object.
                try:
                    data = json.loads(line)
                except json.JSONDecodeError:
                    continue
                token = data.get("message", {}).get("content", "")
                if token:
                    yield token
                if data.get("done"):
                    break


async def is_healthy() -> bool:
    """Return True if the Ollama server responds to a version check."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{OLLAMA_URL}/api/version")
            return resp.status_code == 200
    except httpx.HTTPError:
        return False
