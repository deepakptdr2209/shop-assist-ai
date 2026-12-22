
import type { authenticate } from "../../shopify.server";

import type {
  ShopifyProductMappingResult,
} from "./shopify-product-input.mapper.server";

// Derive the Admin API client type from your existing Shopify setup.
type ShopifyAdmin =
  Awaited<ReturnType<typeof authenticate.admin>>["admin"];

interface ShopifyUserError {
  code: string | null;
  field: string[] | null;
  message: string;
}

interface ShopifyCreatedProduct {
  id: string;
  title: string;
  handle: string;
  status: string;
  variants: {
    nodes: {
      id: string;
      title: string;
      sku: string | null;
      barcode: string | null;
      price: string;
    }[];
  };
}

interface ProductSetGraphQLResponse {
  errors?: {
    message: string;
  }[];

  data?: {
    productSet?: {
      product: ShopifyCreatedProduct | null;
      userErrors: ShopifyUserError[];
    } | null;
  };
}

export interface ProductSetResult {
  success: boolean;
  product?: ShopifyCreatedProduct;
  errors: ShopifyUserError[];
}

const PRODUCT_SET_MUTATION = `#graphql
  mutation ProductSet(
    $identifier: ProductSetIdentifiers
    $input: ProductSetInput!
    $synchronous: Boolean!
  ) {
    productSet(
      identifier: $identifier
      input: $input
      synchronous: $synchronous
    ) {
      product {
        id
        title
        handle
        status

        variants(first: 100) {
          nodes {
            id
            title
            sku
            barcode
            price
          }
        }
      }

      userErrors {
        code
        field
        message
      }
    }
  }
`;

export async function upsertShopifyProduct(
  admin: ShopifyAdmin,
  mappedProduct: ShopifyProductMappingResult,
): Promise<ProductSetResult> {
  const response = await admin.graphql(
    PRODUCT_SET_MUTATION,
    {
      variables: {
        identifier: {
          handle: mappedProduct.identifier.handle,
        },
        input: mappedProduct.input,
        synchronous: true,
      },
    },
  );

  const result =
    (await response.json()) as ProductSetGraphQLResponse;

  // Check HTTP-level errors.
  if (!response.ok) {
    throw new Error(
      `Shopify API request failed: ${response.status} ${response.statusText}`,
    );
  }

  // Check GraphQL-level errors.
  if (result.errors?.length) {
    throw new Error(
      result.errors.map((error) => error.message).join("; "),
    );
  }

  const productSet = result.data?.productSet;

  if (!productSet) {
    throw new Error(
      "Shopify did not return a productSet response.",
    );
  }

  // Check Shopify business validation errors.
  if (productSet.userErrors.length > 0) {
    return {
      success: false,
      errors: productSet.userErrors,
    };
  }

  if (!productSet.product) {
    throw new Error(
      "Shopify returned no product after a successful productSet operation.",
    );
  }

  return {
    success: true,
    product: productSet.product,
    errors: [],
  };
}
