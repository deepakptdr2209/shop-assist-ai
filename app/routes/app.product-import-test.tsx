
import type { ActionFunctionArgs } from "react-router";
import { Form, useActionData } from "react-router";

import { authenticate } from "../shopify.server";

import {
  upsertShopifyProduct,
} from "../services/product-import/products.service.server";

import type {
  ShopifyProductMappingResult,
} from "../services/product-import/shopify-product-input.mapper.server";

const TEST_HANDLE = "shopassist-ai-graphql-test-20261218";

export async function action({ request }: ActionFunctionArgs) {
  const { admin } = await authenticate.admin(request);

  const testProduct: ShopifyProductMappingResult = {
    identifier: {
      handle: TEST_HANDLE,
    },

    input: {
      title: "ShopAssist AI GraphQL Test Product",
      handle: TEST_HANDLE,
      status: "DRAFT",

      productOptions: [
        {
          name: "Title",
          position: 1,
          values: [{ name: "Default Title" }],
        },
      ],

      variants: [
        {
          optionValues: [
            {
              optionName: "Title",
              name: "Default Title",
            },
          ],
          price: "9.99",
          sku: "SHOPASSIST-TEST-001",
        },
      ],
    },

    warnings: [],
  };

  try {
    const result = await upsertShopifyProduct(
      admin,
      testProduct,
    );

    return result;
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unknown Shopify API error.",
      errors: [],
    };
  }
}

export default function ProductImportTest() {
  const result = useActionData<typeof action>();

  return (
    <main style={{ padding: "24px" }}>
      <h1>Shopify Product Import Test</h1>

      <p>
        This test creates one draft product using Shopify
        Admin GraphQL API.
      </p>

      <Form method="post">
        <button type="submit">
          Create Test Product
        </button>
      </Form>

      {result && (
        <section style={{ marginTop: "24px" }}>
          <h2>
            {result.success
              ? "Product created successfully"
              : "Product creation failed"}
          </h2>

          <pre
            style={{
              padding: "16px",
              background: "#f3f3f3",
              overflowX: "auto",
              whiteSpace: "pre-wrap",
            }}
          >
            {JSON.stringify(result, null, 2)}
          </pre>
        </section>
      )}
    </main>
  );
}
