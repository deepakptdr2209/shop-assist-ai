
import os
import httpx

from dotenv import load_dotenv
from langchain.tools import tool

load_dotenv()


@tool
def search_shopify_products(
    search_text: str,
    max_price: float | None = None,
) -> str:
    """
    Search the merchant's real Shopify product catalogue.

    Args:
        search_text: Product keywords, e.g. wireless headphones.
        max_price: Optional maximum product price.
    """

    # 1. Load configuration.
    backend_url = os.getenv("SHOPIFY_BACKEND_URL", "").rstrip("/")
    shop_domain = os.getenv("SHOPIFY_SHOP_DOMAIN", "").strip()
    service_token = os.getenv("SHOPIFY_BRIDGE_TOKEN", "")

    if not backend_url:
        raise RuntimeError("SHOPIFY_BACKEND_URL is not configured.")

    if not shop_domain:
        raise RuntimeError("SHOPIFY_SHOP_DOMAIN is not configured.")

    if not service_token:
        raise RuntimeError("SHOPIFY_BRIDGE_TOKEN is not configured.")

    if not search_text.strip():
        raise ValueError("Search text cannot be empty.")

    if max_price is not None and max_price <= 0:
        raise ValueError("Maximum price must be greater than zero.")

    # 2. Prepare request payload.
    payload = {
        "shop": shop_domain,
        "searchText": search_text.strip(),
        "limit": 8,
    }

    if max_price is not None:
        payload["maxPrice"] = max_price

    headers = {
        "x-shopassist-service-token": service_token,
        "Content-Type": "application/json",
    }

    # 3. Call the Node.js Shopify backend.
    endpoint = f"{backend_url}/api/ai/products"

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

    # 4. Validate backend response.
    if not result.get("success"):
        raise RuntimeError(
            result.get(
                "message",
                "Shopify product search failed.",
            )
        )

    products = result.get("products", [])

    # 5. Return real Shopify products to LangGraph.
    return str({
        "source": "LIVE_SHOPIFY",
        "shop": result.get("shop"),
        "count": len(products),
        "products": products,
    })
