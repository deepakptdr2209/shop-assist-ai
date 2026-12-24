
import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";

import { unauthenticated } from "../shopify.server";

import {
  searchShopifyProducts,
  type ProductSearchInput,
} from "../services/ai/shopify-product-search.server";

function isAuthorized(request: Request): boolean {
  const receivedToken = request.headers.get(
    "x-shopassist-service-token",
  );

  const expectedToken = process.env.SHOPASSIST_AI_SERVICE_TOKEN;

  if (!receivedToken || !expectedToken) {
    return false;
  }

  const received = Buffer.from(receivedToken);
  const expected = Buffer.from(expectedToken);

  if (received.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(received, expected);
}

function validateSearchInput(
  body: unknown,
): ProductSearchInput | null {
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    return null;
  }

  const input = body as Record<string, unknown>;

  if (
    input.searchText !== undefined &&
    (typeof input.searchText !== "string" ||
      input.searchText.length > 200)
  ) {
    return null;
  }

  if (
    input.productType !== undefined &&
    (typeof input.productType !== "string" ||
      input.productType.length > 100)
  ) {
    return null;
  }

  if (
    input.vendor !== undefined &&
    (typeof input.vendor !== "string" ||
      input.vendor.length > 100)
  ) {
    return null;
  }

  if (
    input.maxPrice !== undefined &&
    (typeof input.maxPrice !== "number" ||
      !Number.isFinite(input.maxPrice) ||
      input.maxPrice <= 0)
  ) {
    return null;
  }

  if (
    input.limit !== undefined &&
    (typeof input.limit !== "number" ||
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 20)
  ) {
    return null;
  }

  return {
    searchText: input.searchText as string | undefined,
    productType: input.productType as string | undefined,
    vendor: input.vendor as string | undefined,
    maxPrice: input.maxPrice as number | undefined,
    limit: input.limit as number | undefined,
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method !== "POST") {
    return Response.json(
      { success: false, message: "Method not allowed." },
      { status: 405 },
    );
  }

  // 1. Authenticate the internal Python service.
  if (!isAuthorized(request)) {
    return Response.json(
      { success: false, message: "Unauthorized AI service request." },
      { status: 401 },
    );
  }

  try {
    // 2. Read the search criteria.
    const body: unknown = await request.json();
    const input = validateSearchInput(body);

    if (!input) {
      return Response.json(
        { success: false, message: "Invalid product search request." },
        { status: 400 },
      );
    }

    // 3. Get the fixed development store from server configuration.
    const shopDomain = process.env.SHOPIFY_SHOP_DOMAIN;

    if (!shopDomain) {
      throw new Error("SHOPIFY_SHOP_DOMAIN is not configured.");
    }

    // 4. Retrieve this store's offline Shopify session.
    const { admin, session } = await unauthenticated.admin(shopDomain);

    if (session.shop !== shopDomain) {
      return Response.json(
        { success: false, message: "Shop session validation failed." },
        { status: 403 },
      );
    }

    // 5. Search real Shopify products.
    const products = await searchShopifyProducts(admin, input);

    return Response.json({
      success: true,
      shop: shopDomain,
      count: products.length,
      products,
    });
  } catch (error) {
    console.error("Shopify product search failed:", error);

    return Response.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Product search failed.",
      },
      { status: 500 },
    );
  }
}
