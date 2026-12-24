
import logging
import os
import secrets

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from app.agents.product_agent import build_product_agent


load_dotenv()

logging.basicConfig(level=logging.INFO)

logger = logging.getLogger(__name__)

app = FastAPI(
    title="ShopAssist AI Service",
    description="AI customer support service for ShopAssist AI",
    version="1.0.0",
)


class ChatRequest(BaseModel):
    message: str = Field(
        min_length=1,
        max_length=2000,
    )


class ChatResponse(BaseModel):
    success: bool
    reply: str


def verify_internal_token(token: str | None) -> bool:
    expected_token = os.getenv("SHOPASSIST_AI_CHAT_TOKEN")

    if not token or not expected_token:
        return False

    return secrets.compare_digest(
        token,
        expected_token,
    )


def extract_message_text(content: object) -> str:
    """Extract readable text from an AI message."""

    if isinstance(content, str):
        return content

    if isinstance(content, list):
        text_parts = []

        for block in content:
            if isinstance(block, str):
                text_parts.append(block)

            elif isinstance(block, dict):
                text_value = block.get("text")

                if isinstance(text_value, str):
                    text_parts.append(text_value)

        return "\n".join(text_parts)

    return str(content)


@app.get("/health")
def health_check():
    return {
        "success": True,
        "service": "shopassist-ai",
        "status": "healthy",
    }


@app.post("/chat", response_model=ChatResponse)
def chat(
    payload: ChatRequest,
    x_shopassist_ai_token: str | None = Header(
        default=None,
        alias="x-shopassist-ai-token",
    ),
):
    # 1. Authenticate the Node.js backend.
    if not verify_internal_token(x_shopassist_ai_token):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized AI service request.",
        )

    try:
        # 2. Get the configured single-store agent.
        agent = build_product_agent()

        # 3. Execute the customer message.
        result = agent.invoke(
            {
                "messages": [
                    {
                        "role": "user",
                        "content": payload.message.strip(),
                    }
                ]
            }
        )

        # 4. Find the final AI response.
        messages = result.get("messages", [])

        final_message = next(
            (
                message
                for message in reversed(messages)
                if getattr(message, "type", None) == "ai"
                and not getattr(message, "tool_calls", [])
            ),
            None,
        )

        if final_message is None:
            raise RuntimeError(
                "AI agent did not return a final response."
            )

        reply = extract_message_text(final_message.content)

        if not reply.strip():
            raise RuntimeError(
                "AI agent returned an empty response."
            )

        return ChatResponse(
            success=True,
            reply=reply,
        )

    except Exception:
        logger.exception("ShopAssist AI agent execution failed.")

        raise HTTPException(
            status_code=502,
            detail="ShopAssist AI could not process this message.",
        )
