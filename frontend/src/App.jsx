import { useEffect, useRef, useState } from "react";

// Backend endpoints are proxied by Vite (see vite.config.js).
const CHAT_URL = "/api/chat";
const HEALTH_URL = "/health";

export default function App() {
  const [messages, setMessages] = useState([]); // {role, content}
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [status, setStatus] = useState({ ollama: "checking", model: "" });
  const scrollRef = useRef(null);

  // Check backend/Ollama health on mount.
  useEffect(() => {
    fetch(HEALTH_URL)
      .then((r) => r.json())
      .then((d) => setStatus({ ollama: d.ollama, model: d.model }))
      .catch(() => setStatus({ ollama: "down", model: "" }));
  }, []);

  // Auto-scroll to the newest message.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  async function sendMessage(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || isStreaming) return;

    const nextMessages = [...messages, { role: "user", content: text }];
    setMessages(nextMessages);
    setInput("");
    setIsStreaming(true);

    // Add an empty assistant message we'll fill as tokens arrive.
    setMessages((m) => [...m, { role: "assistant", content: "" }]);

    try {
      const res = await fetch(CHAT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Server responded ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      // Read the streamed chunks and append to the last message.
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((m) => {
          const updated = [...m];
          updated[updated.length - 1] = {
            role: "assistant",
            content: updated[updated.length - 1].content + chunk,
          };
          return updated;
        });
      }
    } catch (err) {
      setMessages((m) => {
        const updated = [...m];
        updated[updated.length - 1] = {
          role: "assistant",
          content: `⚠️ Something went wrong: ${err.message}. Is the backend running?`,
        };
        return updated;
      });
    } finally {
      setIsStreaming(false);
    }
  }

  const dotClass =
    status.ollama === "up"
      ? "dot up"
      : status.ollama === "checking"
      ? "dot checking"
      : "dot down";

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="logo">🤖</span>
          <div>
            <h1>AI Chatbot</h1>
            <p className="subtitle">FastAPI · React · Ollama</p>
          </div>
        </div>
        <div className="status">
          <span className={dotClass} />
          {status.ollama === "up"
            ? `Online · ${status.model}`
            : status.ollama === "checking"
            ? "Connecting…"
            : "Ollama offline"}
        </div>
      </header>

      <main className="chat" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="empty">
            <h2>👋 Ask me anything</h2>
            <p>Your messages are processed locally by Ollama — private and free.</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="avatar">{m.role === "user" ? "🧑" : "🤖"}</div>
            <div className="bubble">
              {m.content || <span className="typing">▋</span>}
            </div>
          </div>
        ))}
      </main>

      <form className="composer" onSubmit={sendMessage}>
        <input
          type="text"
          value={input}
          placeholder="Type your message…"
          onChange={(e) => setInput(e.target.value)}
          disabled={isStreaming}
        />
        <button type="submit" disabled={isStreaming || !input.trim()}>
          {isStreaming ? "…" : "Send"}
        </button>
      </form>
    </div>
  );
}
