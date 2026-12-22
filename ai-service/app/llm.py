import os

from dotenv import load_dotenv
from langchain_openai import ChatOpenAI

load_dotenv()


def get_chat_model() -> ChatOpenAI:
    api_key = os.getenv("VAAYA_API_KEY")

    if not api_key:
        raise RuntimeError("VAAYA_API_KEY is missing.")

    return ChatOpenAI(
        model=os.getenv(
            "VAAYA_MODEL",
            "openai/gpt-oss-120b:free",
        ),
        api_key=api_key,
        base_url=os.getenv(
            "VAAYA_BASE_URL",
            "https://vaaya.ai/api/llm/v1",
        ),
        temperature=0.1,
        max_retries=2,
        timeout=30,
    )