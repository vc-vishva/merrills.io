# AI Chatbot 🤖

A full-stack AI chatbot built with **FastAPI** (Python) and **React** (Vite), powered by a **locally-hosted LLM via [Ollama](https://ollama.com)** — no API keys, no cost.

Responses stream token-by-token in real time, just like ChatGPT.

## ✨ Features

- 💬 Real-time streaming responses (Server-Sent Events)
- 🧠 Conversation memory (multi-turn context)
- 🖥️ Clean, responsive React chat UI
- 🔌 Runs 100% locally with Ollama — private & free
- ⚡ Async FastAPI backend
- 🩺 Health-check endpoint

## 🏗️ Architecture

```
┌──────────────┐      HTTP / SSE      ┌──────────────┐      HTTP      ┌──────────┐
│  React (UI)  │  ───────────────▶   │  FastAPI     │  ──────────▶  │  Ollama  │
│  Vite        │  ◀───────────────   │  backend     │  ◀──────────  │  (LLM)   │
└──────────────┘   streamed tokens    └──────────────┘                └──────────┘
```

## 📦 Tech Stack

| Layer     | Technology                     |
|-----------|--------------------------------|
| Frontend  | React 18, Vite                 |
| Backend   | FastAPI, Uvicorn, httpx        |
| LLM       | Ollama (e.g. `llama3.2`)       |

## 🚀 Getting Started

### 1. Prerequisites

- [Python 3.10+](https://www.python.org/)
- [Node.js 18+](https://nodejs.org/)
- [Ollama](https://ollama.com/download)

### 2. Install & run Ollama

```bash
# After installing Ollama, pull a model:
ollama pull llama3.2

# Ollama runs a local server automatically at http://localhost:11434
```

### 3. Start the backend

```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

pip install -r requirements.txt
cp .env.example .env        # (optional) adjust settings
uvicorn main:app --reload
```

Backend runs at **http://localhost:8000** — docs at **http://localhost:8000/docs**.

### 4. Start the frontend

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser and start chatting! 🎉

## 📁 Project Structure

```
AI-chatbot/
├── backend/
│   ├── main.py            # FastAPI app + streaming chat endpoint
│   ├── ollama_client.py   # Talks to the Ollama API
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Chat UI + streaming logic
│   │   ├── App.css
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
└── README.md
```

## 🔧 Configuration

Backend settings live in `backend/.env` (see `.env.example`):

| Variable       | Default                    | Description               |
|----------------|----------------------------|---------------------------|
| `OLLAMA_URL`   | `http://localhost:11434`   | Ollama server URL         |
| `OLLAMA_MODEL` | `llama3.2`                 | Model to use              |

## 📄 License

MIT — feel free to use this in your portfolio.
