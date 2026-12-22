
import type { authenticate } from "../../shopify.server";

type ShopifyAdmin = Awaited<
  ReturnType<typeof authenticate.admin>
>["admin"];

export interface ProductSearchInput {
  searchText?: string;
  productType?: string;
  vendor?: string;
  maxPrice?: number;
  limit?: number;
}

export interface ShopifyProductSearchResult {
  id: string;
  title: string;
  handle: string;
  description: string;
  vendor: string;
  productType: string;
  status: string;
  onlineStoreUrl: string | null;

  featuredImage: {
    url: string;
    altText: string | null;
  } | null;

  priceRange: {
    min: {
      amount: string;
      currencyCode: string;
    };
    max: {
      amount: string;
      currencyCode: string;
    };
  };

  variants: {
    id: string;
    title: string;
    sku: string | null;
    price: string;
    availableForSale: boolean;
    selectedOptions: {
      name: string;
      value: string;
    }[];
  }[];
}

interface ShopifyProductsResponse {
  errors?: Array<{ message: string }>;

  data?: {
    products: {
      nodes: Array<{
        id: string;
        title: string;
        handle: string;
        description: string;
        vendor: string;
        productType: string;
        status: string;
        onlineStoreUrl: string | null;

        featuredImage: {
          url: string;
          altText: string | null;
        } | null;

        priceRangeV2: {
          minVariantPrice: {
            amount: string;
            currencyCode: string;
          };
          maxVariantPrice: {
            amount: string;
            currencyCode: string;
          };
        };

        variants: {
          nodes: ShopifyProductSearchResult["variants"];
        };
      }>;
    };
  };
}

const PRODUCT_SEARCH_QUERY = `#graphql
  query ShopAssistProductSearch(
    $first: Int!
    $query: String!
    $sortKey: ProductSortKeys!
  ) {
    products(
      first: $first
      query: $query
      sortKey: $sortKey
    ) {
      nodes {
        id
        title
        handle
        description
        vendor
        productType
        status
        onlineStoreUrl

        featuredImage {
          url
          altText
        }

        priceRangeV2 {
          minVariantPrice {
            amount
            currencyCode
          }
          maxVariantPrice {
            amount
            currencyCode
          }
        }

        variants(first: 20) {
          nodes {
            id
            title
            sku
            price
            availableForSale

            selectedOptions {
              name
              value
            }
          }
        }
      }
    }
  }
`;

function escapeSearchValue(value: string): string {
  return `"${value
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')}"`;
}

function buildShopifySearchQuery(
  input: ProductSearchInput,
): string {
  const conditions: string[] = [
    "status:active",
    
  ];

  if (input.searchText?.trim()) {
    conditions.push(escapeSearchValue(input.searchText));
  }

  if (input.productType?.trim()) {
    conditions.push(
      `product_type:${escapeSearchValue(input.productType)}`,
    );
  }

  if (input.vendor?.trim()) {
    conditions.push(
      `vendor:${escapeSearchValue(input.vendor)}`,
    );
  }

  if (input.maxPrice !== undefined) {
    if (
      !Number.isFinite(input.maxPrice) ||
      input.maxPrice <= 0
    ) {
      throw new Error(
        "Maximum price must be a positive number.",
      );
    }

    conditions.push(`price:<${input.maxPrice}`);
  }

  return conditions.join(" AND ");
}

export async function searchShopifyProducts(
  admin: ShopifyAdmin,
  input: ProductSearchInput,
): Promise<ShopifyProductSearchResult[]> {
  const limit = Math.min(
    Math.max(input.limit ?? 8, 1),
    20,
  );

  const searchQuery = buildShopifySearchQuery(input);

  const response = await admin.graphql(
    PRODUCT_SEARCH_QUERY,
    {
      variables: {
        first: limit,
        query: searchQuery,
        sortKey: input.searchText?.trim()
          ? "RELEVANCE"
          : "TITLE",
      },
    },
  );

  if (!response.ok) {
    throw new Error(
      `Shopify product search failed: ${response.status} ${response.statusText}`,
    );
  }

  const result =
    (await response.json()) as ShopifyProductsResponse;

  if (result.errors?.length) {
    throw new Error(
      result.errors.map((error) => error.message).join("; "),
    );
  }

  const products = result.data?.products?.nodes;

  if (!products) {
    throw new Error(
      "Shopify returned an invalid product search response.",
    );
  }

  return products.map((product) => ({
    id: product.id,
    title: product.title,
    handle: product.handle,
    description: product.description,
    vendor: product.vendor,
    productType: product.productType,
    status: product.status,
    onlineStoreUrl: product.onlineStoreUrl,
    featuredImage: product.featuredImage,

    priceRange: {
      min: product.priceRangeV2.minVariantPrice,
      max: product.priceRangeV2.maxVariantPrice,
    },

    variants: product.variants.nodes,
  }));
}
