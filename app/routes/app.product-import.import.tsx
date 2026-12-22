
import type { ActionFunctionArgs } from "react-router";

import { authenticate } from "../shopify.server";

import {
  parseProductCsv,
  CsvParserError,
} from "../services/product-import/csv-parser.server";

import {
  validateProductCsv,
} from "../services/product-import/csv-validator.server";

import {
  groupProductRows,
} from "../services/product-import/product-mapper.server";

import {
  mapShopifyProduct,
} from "../services/product-import/shopify-product-input.mapper.server";

import {
  upsertShopifyProduct,
} from "../services/product-import/products.service.server";

import {
  getShopifyLocations,
} from "../services/product-import/locations.service.server";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_PRODUCTS_PER_IMPORT = 200;
const CONCURRENT_IMPORTS = 2;

interface ImportItemResult {
  title: string;
  handle: string;
  status: "imported" | "failed";
  productId?: string;
  variantsCount: number;
  inventoryVariantsCount: number;
  warnings: string[];
  errors: string[];
}

/**
 * Checks whether any variant has a Shopify-managed
 * inventory quantity in the uploaded CSV.
 */
function hasShopifyTrackedInventory(
  products: ReturnType<typeof groupProductRows>,
): boolean {
  return products.some((product) =>
    product.variants.some((variant) => {
      const quantity =
        variant.raw["Inventory quantity"]?.trim() ?? "";

      const tracker =
        variant.raw["Inventory tracker"]?.trim().toLowerCase() ?? "";

      return quantity !== "" && tracker === "shopify";
    }),
  );
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    // 1. Authenticate the merchant.
    const { admin } = await authenticate.admin(request);

    // 2. Read multipart form data.
    const formData = await request.formData();

    const file = formData.get("file");
    const confirmation = formData.get("confirmUpsert");
    const rawLocationId = formData.get("inventoryLocationId");

    if (!file || typeof file === "string") {
      return Response.json(
        {
          success: false,
          message: "Please upload a CSV file.",
        },
        { status: 400 },
      );
    }

    // 3. Require explicit confirmation for product upserts.
    if (confirmation !== "true") {
      return Response.json(
        {
          success: false,
          message: "Please confirm the product update behavior.",
        },
        { status: 400 },
      );
    }

    // 4. Validate file.
    if (!file.name.toLowerCase().endsWith(".csv")) {
      return Response.json(
        {
          success: false,
          message: "Only CSV files are supported.",
        },
        { status: 400 },
      );
    }

    if (file.size === 0) {
      return Response.json(
        {
          success: false,
          message: "Uploaded CSV file is empty.",
        },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return Response.json(
        {
          success: false,
          message: "CSV file cannot exceed 5 MB.",
        },
        { status: 413 },
      );
    }

    // 5. Parse CSV.
    const csvContent = await file.text();

    const parsedCsv = parseProductCsv(csvContent);

    // 6. Validate CSV before modifying Shopify.
    const validation = validateProductCsv(parsedCsv);

    if (!validation.isValid) {
      return Response.json(
        {
          success: false,
          stage: "validation",
          message: "CSV validation failed. No products were imported.",
          errors: validation.errors,
          warnings: validation.warnings,
        },
        { status: 422 },
      );
    }

    // 7. Group rows into products and variants.
    const products = groupProductRows(parsedCsv);

    if (products.length > MAX_PRODUCTS_PER_IMPORT) {
      return Response.json(
        {
          success: false,
          message: `This import contains ${products.length} products. The current limit is ${MAX_PRODUCTS_PER_IMPORT} products per import.`,
        },
        { status: 400 },
      );
    }

    // 8. Determine whether inventory synchronization is required.
    const requiresInventoryLocation =
      hasShopifyTrackedInventory(products);

    const inventoryLocationId =
      typeof rawLocationId === "string"
        ? rawLocationId.trim()
        : "";

    let selectedLocationName: string | undefined;

    // 9. Validate the selected location against this shop.
    if (requiresInventoryLocation) {
      if (!inventoryLocationId) {
        return Response.json(
          {
            success: false,
            stage: "inventory",
            message:
              "This CSV contains Shopify-tracked inventory quantities. Please select an inventory location.",
          },
          { status: 400 },
        );
      }

      const locations = await getShopifyLocations(admin);

      const selectedLocation = locations.find(
        (location) => location.id === inventoryLocationId,
      );

      if (!selectedLocation) {
        return Response.json(
          {
            success: false,
            stage: "inventory",
            message:
              "The selected inventory location does not belong to this store or is not an active location. Please select a valid location.",
          },
          { status: 400 },
        );
      }

      selectedLocationName = selectedLocation.name;
    }

    // 10. Prepare result entries.
    const results: ImportItemResult[] = new Array(products.length);

    let nextIndex = 0;

    // 11. Import products with bounded concurrency.
    async function importWorker() {
      while (true) {
        const index = nextIndex++;

        if (index >= products.length) {
          return;
        }

        const csvProduct = products[index];

        if (!csvProduct) {
          continue;
        }

        let warnings: string[] = [];

        try {
          // Map product and its variants.
          const mappedProduct = mapShopifyProduct(csvProduct, {
            inventoryLocationId: requiresInventoryLocation
              ? inventoryLocationId
              : undefined,
          });

          warnings = mappedProduct.warnings;

          const inventoryVariantsCount =
            mappedProduct.input.variants.filter(
              (variant) =>
                (variant.inventoryQuantities?.length ?? 0) > 0,
            ).length;

          // Create or update product in Shopify.
          const shopifyResult = await upsertShopifyProduct(
            admin,
            mappedProduct,
          );

          if (!shopifyResult.success || !shopifyResult.product) {
            results[index] = {
              title: csvProduct.title,
              handle: csvProduct.handle,
              status: "failed",
              variantsCount: csvProduct.variants.length,
              inventoryVariantsCount,
              warnings,
              errors: shopifyResult.errors.map(
                (error) => error.message,
              ),
            };

            continue;
          }

          results[index] = {
            title: shopifyResult.product.title,
            handle: shopifyResult.product.handle,
            status: "imported",
            productId: shopifyResult.product.id,
            variantsCount: csvProduct.variants.length,
            inventoryVariantsCount,
            warnings,
            errors: [],
          };
        } catch (error) {
          results[index] = {
            title: csvProduct.title,
            handle: csvProduct.handle,
            status: "failed",
            variantsCount: csvProduct.variants.length,
            inventoryVariantsCount: 0,
            warnings,
            errors: [
              error instanceof Error
                ? error.message
                : "Unknown Shopify import error.",
            ],
          };
        }
      }
    }

    const workerCount = Math.min(
      CONCURRENT_IMPORTS,
      products.length,
    );

    await Promise.all(
      Array.from(
        { length: workerCount },
        () => importWorker(),
      ),
    );

    // 12. Calculate final results.
    const completedResults = results.filter(
      (result): result is ImportItemResult =>
        result !== undefined,
    );

    const importedCount = completedResults.filter(
      (result) => result.status === "imported",
    ).length;

    const failedCount = completedResults.filter(
      (result) => result.status === "failed",
    ).length;

    const importedInventoryVariants =
      completedResults.reduce(
        (total, result) =>
          total +
          (result.status === "imported"
            ? result.inventoryVariantsCount
            : 0),
        0,
      );

    return Response.json({
      success: failedCount === 0,
      stage: "completed",
      message:
        failedCount === 0
          ? "All products were imported successfully."
          : "Import completed with some failures.",

      summary: {
        totalProducts: products.length,
        importedProducts: importedCount,
        failedProducts: failedCount,

        totalVariants: products.reduce(
          (total, product) =>
            total + product.variants.length,
          0,
        ),

        inventoryLocation: selectedLocationName ?? null,
        inventoryVariantsUpdated: importedInventoryVariants,
      },

      results: completedResults,
    });
  } catch (error) {
    console.error(
      "Shopify CSV product import failed:",
      error,
    );

    const isCsvError = error instanceof CsvParserError;

    return Response.json(
      {
        success: false,
        message: isCsvError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Unable to import products.",
      },
      { status: isCsvError ? 400 : 500 },
    );
  }
}
