
import { timingSafeEqual } from "node:crypto";
import type { ActionFunctionArgs } from "react-router";

import { unauthenticated } from "../shopify.server";

import {
  searchShopifyProducts,
  type ProductSearchInput,
} from "../services/ai/shopify-product-search.server";

interface ProductSearchRequest extends ProductSearchInput {
  shop: string;
}

function isValidServiceToken(request: Request): boolean {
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

function isValidShopDomain(shop: string): boolean {
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop);
}

function validateSearchInput(
  body: unknown,
): ProductSearchRequest | null {
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    return null;
  }

  const input = body as Record<string, unknown>;

  if (
    typeof input.shop !== "string" ||
    !isValidShopDomain(input.shop)
  ) {
    return null;
  }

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
    shop: input.shop,
    searchText: input.searchText as string | undefined,
    productType: input.productType as string | undefined,
    vendor: input.vendor as string | undefined,
    maxPrice: input.maxPrice as number | undefined,
    limit: input.limit as number | undefined,
  };
}

export async function action({
  request,
}: ActionFunctionArgs) {
  // 1. Only allow POST requests.
  if (request.method !== "POST") {
    return Response.json(
      {
        success: false,
        message: "Method not allowed.",
      },
      { status: 405 },
    );
  }

  // 2. Authenticate the internal Python AI service.
  if (!isValidServiceToken(request)) {
    return Response.json(
      {
        success: false,
        message: "Unauthorized AI service request.",
      },
      { status: 401 },
    );
  }

  try {
    // 3. Parse and validate request body.
    const body: unknown = await request.json();

    const input = validateSearchInput(body);

    if (!input) {
      return Response.json(
        {
          success: false,
          message: "Invalid product search request.",
        },
        { status: 400 },
      );
    }

    // 4. Retrieve the authenticated shop's offline session.
    const { admin, session } = await unauthenticated.admin(
      input.shop,
    );

    // 5. Ensure the returned session belongs to the requested shop.
    if (session.shop !== input.shop) {
      return Response.json(
        {
          success: false,
          message: "Shop session validation failed.",
        },
        { status: 403 },
      );
    }

    // 6. Search Shopify products.
    const products = await searchShopifyProducts(admin, {
      searchText: input.searchText,
      productType: input.productType,
      vendor: input.vendor,
      maxPrice: input.maxPrice,
      limit: input.limit,
    });

    // 7. Return normalized product data to Python.
    return Response.json({
      success: true,
      shop: session.shop,
      count: products.length,
      products,
    });
  } catch (error) {
    console.error("AI Shopify product search failed:", error);

    return Response.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Shopify product search failed.",
      },
      { status: 500 },
    );
  }
}
