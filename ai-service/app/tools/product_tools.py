
import json
import os

import httpx

from dotenv import load_dotenv
from langchain.tools import tool

load_dotenv()


def create_search_shopify_products_tool():
    """
    Create a product search tool for the configured Shopify store.

    Shopify authentication and store selection are handled
    by the Node.js backend.
    """

    backend_url = os.getenv("SHOPIFY_BACKEND_URL", "").rstrip("/")
    service_token = os.getenv("SHOPIFY_BRIDGE_TOKEN", "")

    if not backend_url:
        raise RuntimeError("SHOPIFY_BACKEND_URL is not configured.")

    if not service_token:
        raise RuntimeError("SHOPIFY_BRIDGE_TOKEN is not configured.")

    endpoint = f"{backend_url}/api/ai/products"

    @tool
    def search_shopify_products(
        search_text: str,
        max_price: float | None = None,
    ) -> str:
        """
        Search the configured Shopify store's live product catalogue.

        Args:
            search_text: Product keywords, such as wireless headphones.
            max_price: Optional maximum product price.
        """

        if not search_text.strip():
            raise ValueError("Search text cannot be empty.")

        if max_price is not None and max_price <= 0:
            raise ValueError("Maximum price must be positive.")

        payload = {
            "searchText": search_text.strip(),
            "limit": 8,
        }

        if max_price is not None:
            payload["maxPrice"] = max_price

        headers = {
            "x-shopassist-service-token": service_token,
            "Content-Type": "application/json",
        }

        try:
            response = httpx.post(
                endpoint,
                json=payload,
                headers=headers,
                timeout=20.0,
            )

            response.raise_for_status()
            result = response.json()

        except httpx.HTTPStatusError as error:
            raise RuntimeError(
                f"Shopify backend returned HTTP "
                f"{error.response.status_code}: "
                f"{error.response.text}"
            ) from error

        except httpx.RequestError as error:
            raise RuntimeError(
                f"Could not connect to Shopify backend: {error}"
            ) from error

        except ValueError as error:
            raise RuntimeError(
                "Shopify backend returned invalid JSON."
            ) from error

        if not isinstance(result, dict) or not result.get("success"):
            raise RuntimeError(
                result.get("message", "Shopify product search failed.")
                if isinstance(result, dict)
                else "Invalid Shopify backend response."
            )

        return json.dumps(
            {
                "source": "LIVE_SHOPIFY",
                "shop": result.get("shop"),
                "count": result.get("count", 0),
                "products": result.get("products", []),
            },
            ensure_ascii=False,
        )

    return search_shopify_products
