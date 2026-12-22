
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

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

/**
 * Determines whether the uploaded CSV contains inventory
 * quantities managed by Shopify.
 *
 * A location is only required when:
 * 1. Inventory quantity is provided.
 * 2. Inventory tracker is set to "shopify".
 */
function hasShopifyTrackedInventory(
  rows: Array<{ values: Record<string, string> }>,
): boolean {
  return rows.some(({ values }) => {
    const quantity =
      values["Inventory quantity"]?.trim() ?? "";

    const tracker =
      values["Inventory tracker"]?.trim().toLowerCase() ?? "";

    return quantity !== "" && tracker === "shopify";
  });
}

export async function action({ request }: ActionFunctionArgs) {
  // Authenticate outside the try block so Shopify authentication
  // redirects and responses are not swallowed by our error handler.
  await authenticate.admin(request);

  try {
    // 1. Read uploaded file.
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return Response.json(
        {
          success: false,
          message: "Please upload a CSV file.",
        },
        { status: 400 },
      );
    }

    // 2. Validate file name.
    if (!file.name.toLowerCase().endsWith(".csv")) {
      return Response.json(
        {
          success: false,
          message: "Only CSV files are supported.",
        },
        { status: 400 },
      );
    }

    // 3. Validate file size.
    if (file.size === 0) {
      return Response.json(
        {
          success: false,
          message: "Uploaded file is empty.",
        },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return Response.json(
        {
          success: false,
          message: "File size cannot exceed 5 MB.",
        },
        { status: 413 },
      );
    }

    // 4. Read CSV contents.
    const csvContent = await file.text();

    // 5. Parse CSV.
    const parsedCsv = parseProductCsv(csvContent);

    // 6. Validate CSV rows.
    const validation = validateProductCsv(parsedCsv);

    if (!validation.isValid) {
      return Response.json(
        {
          success: false,
          stage: "validation",
          message: "CSV validation failed. Please correct the errors.",
          totalRows: validation.totalRows,
          validRows: validation.validRows.length,
          invalidRows: validation.invalidRows.length,
          errors: validation.errors,
          warnings: validation.warnings,
        },
        { status: 422 },
      );
    }

    // 7. Group CSV rows into products and variants.
    const products = groupProductRows(parsedCsv);

    if (products.length === 0) {
      return Response.json(
        {
          success: false,
          message: "No products found in the uploaded CSV.",
        },
        { status: 422 },
      );
    }

    // 8. Determine whether an inventory location is required.
    const requiresInventoryLocation =
      hasShopifyTrackedInventory(parsedCsv.rows);

    // 9. Map products to Shopify GraphQL input for preview.
    // No inventory location is passed here because this is
    // only a preview operation. The actual import route
    // receives the selected location.
    const productPreviews = products.map((product) => {
      const mapped = mapShopifyProduct(product);

      return {
        title: mapped.input.title,
        handle: mapped.input.handle,
        vendor: mapped.input.vendor ?? "",
        status: mapped.input.status ?? "DRAFT",
        variantsCount: mapped.input.variants.length,
        imagesCount: mapped.input.files?.length ?? 0,
        warnings: mapped.warnings,
      };
    });

    // 10. Calculate preview summary.
    const summary = {
      totalRows: parsedCsv.rows.length,
      totalProducts: products.length,

      totalVariants: productPreviews.reduce(
        (total, product) => total + product.variantsCount,
        0,
      ),

      totalImages: productPreviews.reduce(
        (total, product) => total + product.imagesCount,
        0,
      ),

      hasInventoryQuantities: requiresInventoryLocation,
    };

    // 11. Return preview information.
    return Response.json({
      success: true,
      stage: "preview",
      message: "CSV processed successfully.",
      summary,
      products: productPreviews,
    });
  } catch (error) {
    console.error("Product CSV upload failed:", error);

    const isCsvError = error instanceof CsvParserError;

    return Response.json(
      {
        success: false,
        message: isCsvError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Unable to process CSV file.",
      },
      { status: isCsvError ? 400 : 422 },
    );
  }
}
