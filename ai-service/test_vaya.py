import os

from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

api_key = os.getenv("VAAYA_API_KEY")

if not api_key:
    raise RuntimeError("VAAYA_API_KEY is missing from .env")

client = OpenAI(
    base_url=os.getenv(
        "VAAYA_BASE_URL",
        "https://vaaya.ai/api/llm/v1",
    ),
    api_key=api_key,
)

response = client.chat.completions.create(
    model=os.getenv("VAAYA_MODEL", "vaaya/free"),
    messages=[
        {
            "role": "system",
            "content": "You are ShopAssist AI, a helpful ecommerce customer support assistant.",
        },
        {
            "role": "user",
            "content": "Hello! Introduce yourself as ShopAssist AI.",
        },
    ],
)

print("AI Response:")
print(response.choices[0].message.content)

print("\nToken usage:")
print(response.usage)