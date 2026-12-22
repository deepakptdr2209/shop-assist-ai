import json
import os

from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

client = OpenAI(
    base_url=os.getenv("VAAYA_BASE_URL"),
    api_key=os.getenv("VAAYA_API_KEY"),
)

MODEL = os.getenv(
    "VAAYA_MODEL",
    "openai/gpt-oss-120b:free",
)

tools = [
    {
        "type": "function",
        "function": {
            "name": "search_shopify_products",
            "description": (
                "Search the Shopify store for products "
                "matching customer requirements."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "search_text": {
                        "type": "string",
                        "description": "Product search keywords",
                    },
                    "max_price": {
                        "type": "number",
                        "description": "Maximum product price",
                    },
                },
                "required": ["search_text", "max_price"],
                "additionalProperties": False,
            },
        },
    }
]

response = client.chat.completions.create(
    model=MODEL,
    messages=[
        {
            "role": "system",
            "content": (
                "You are ShopAssist AI. "
                "Use the product search tool whenever "
                "a customer asks for product recommendations."
            ),
        },
        {
            "role": "user",
            "content": "Find wireless headphones under $100.",
        },
    ],
    tools=tools,
    tool_choice="auto",
)

message = response.choices[0].message

if not message.tool_calls:
    print("Model did not return a tool call.")
    print("Response:", message.content)
    raise SystemExit(1)

for tool_call in message.tool_calls:
    print("\nTool selected:", tool_call.function.name)
    print("Arguments:")
    print(json.dumps(
        json.loads(tool_call.function.arguments),
        indent=2,
    ))

print("\nTool calling test successful!")