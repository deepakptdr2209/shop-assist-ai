
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useFetcher } from "react-router";

interface ChatApiResponse {
  success: boolean;
  reply?: string;
  message?: string;
}

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
}

export default function AIChat() {
  const fetcher = useFetcher<ChatApiResponse>();

  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const messageId = useRef(0);
  const handledResponse = useRef<ChatApiResponse | undefined>(
    undefined,
  );

  const isLoading = fetcher.state !== "idle";

  // Add the assistant response once the request finishes.
  useEffect(() => {
    const response = fetcher.data;

    if (
      fetcher.state !== "idle" ||
      !response ||
      response === handledResponse.current
    ) {
      return;
    }

    handledResponse.current = response;

    if (response.success && response.reply) {
      setError(null);

      setMessages((previous) => [
        ...previous,
        {
          id: ++messageId.current,
          role: "assistant",
          content: response.reply!,
        },
      ]);
    } else {
      setError(
        response.message ?? "Unable to get an AI response.",
      );
    }
  }, [fetcher.state, fetcher.data]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const message = input.trim();

    if (!message || isLoading) {
      return;
    }

    setError(null);

    // Show the customer message immediately.
    setMessages((previous) => [
      ...previous,
      {
        id: ++messageId.current,
        role: "user",
        content: message,
      },
    ]);

    setInput("");

    // Send the message to the authenticated Node.js bridge.
    fetcher.submit(
      { message },
      {
        method: "post",
        action: "/api/ai/chat",
        encType: "application/json",
      },
    );
  }

  return (
    <main
      style={{
        maxWidth: 850,
        margin: "0 auto",
        padding: 24,
      }}
    >
      <header style={{ marginBottom: 24 }}>
        <h1>ShopAssist AI</h1>

        <p style={{ color: "#666" }}>
          AI-powered customer support for your Shopify store.
        </p>
      </header>

      {/* Chat container */}
      <section
        style={{
          border: "1px solid #ddd",
          borderRadius: 12,
          background: "#fff",
          overflow: "hidden",
        }}
      >
        {/* Chat header */}
        <div
          style={{
            padding: 18,
            borderBottom: "1px solid #eee",
            background: "#f9fafb",
          }}
        >
          <strong>ShopAssist AI Assistant</strong>

          <p
            style={{
              fontSize: 13,
              color: "#15803d",
              margin: "5px 0 0",
            }}
          >
            ● AI assistant ready
          </p>
        </div>

        {/* Messages */}
        <div
          aria-live="polite"
          style={{
            minHeight: 400,
            maxHeight: 550,
            overflowY: "auto",
            padding: 20,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {messages.length === 0 && (
            <div
              style={{
                margin: "auto",
                textAlign: "center",
                color: "#666",
              }}
            >
              <h2 style={{ color: "#222" }}>
                Hello! How can I help you?
              </h2>

              <p>
                Ask me about products, prices, and availability.
              </p>

              <p style={{ fontSize: 13 }}>
                Example: Find me a backpack under ₹1000.
              </p>
            </div>
          )}

          {messages.map((message) => (
            <div
              key={message.id}
              style={{
                alignSelf:
                  message.role === "user"
                    ? "flex-end"
                    : "flex-start",
                maxWidth: "85%",
                padding: "12px 16px",
                borderRadius: 12,
                background:
                  message.role === "user"
                    ? "#008060"
                    : "#f1f3f5",
                color:
                  message.role === "user"
                    ? "#fff"
                    : "#222",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                lineHeight: 1.6,
              }}
            >
              {message.content}
            </div>
          ))}

          {isLoading && (
            <div
              style={{
                alignSelf: "flex-start",
                padding: 14,
                borderRadius: 12,
                background: "#f1f3f5",
                color: "#555",
              }}
            >
              ShopAssist AI is thinking...
            </div>
          )}
        </div>

        {/* Error */}
        {error && (
          <div
            role="alert"
            style={{
              margin: "0 20px 16px",
              padding: 12,
              background: "#fff1f0",
              color: "#b42318",
              borderRadius: 8,
            }}
          >
            {error}
          </div>
        )}

        {/* Message input */}
        <form
          onSubmit={handleSubmit}
          style={{
            display: "flex",
            gap: 10,
            padding: 16,
            borderTop: "1px solid #eee",
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask about products..."
            maxLength={2000}
            disabled={isLoading}
            style={{
              flex: 1,
              minWidth: 0,
              padding: 13,
              border: "1px solid #ccc",
              borderRadius: 8,
              outline: "none",
            }}
          />

          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            style={{
              padding: "12px 22px",
              background: "#008060",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: isLoading ? "not-allowed" : "pointer",
              opacity: isLoading || !input.trim() ? 0.6 : 1,
            }}
          >
            {isLoading ? "Sending..." : "Send"}
          </button>
        </form>
      </section>
    </main>
  );
}
