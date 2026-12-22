
import { readFileSync, writeFileSync } from "node:fs";

import { parseProductCsv } from "../app/services/product-import/csv-parser.server";

import { validateProductCsv } from "../app/services/product-import/csv-validator.server";

import { groupProductRows } from "../app/services/product-import/product-mapper.server";

import { mapShopifyProduct } from "../app/services/product-import/shopify-product-input.mapper.server";

try {
  const csvContent = readFileSync(
    "./product_template.csv",
    "utf-8",
  );

  const parsed = parseProductCsv(csvContent);

  const validation = validateProductCsv(parsed);

  if (!validation.isValid) {
    console.error("CSV validation failed.");
    console.table(validation.errors);
    process.exitCode = 1;
  } else {
    const products = groupProductRows(parsed);

    const mappedProducts = products.map(mapShopifyProduct);

    const totalVariants = mappedProducts.reduce(
      (total, item) => total + item.input.variants.length,
      0,
    );

    console.log("\n========== SHOPIFY PRODUCT MAPPING ==========\n");

    console.log("Products mapped:", mappedProducts.length);
    console.log("Variants mapped:", totalVariants);

    for (const item of mappedProducts) {
      console.log("\nProduct:", item.input.title);
      console.log("Handle:", item.input.handle);
      console.log(
        "Options:",
        item.input.productOptions.map((option) => option.name),
      );
      console.log("Variants:", item.input.variants.length);
      console.log("Images:", item.input.files?.length ?? 0);
      console.log("Warnings:", item.warnings);
    }

    writeFileSync(
      "./product-set-preview.json",
      JSON.stringify(mappedProducts, null, 2),
      "utf-8",
    );

    console.log("\nGenerated: product-set-preview.json");
    console.log("\n=============================================\n");
  }
} catch (error) {
  console.error(
    "Product mapping failed:",
    error instanceof Error ? error.message : error,
  );

  process.exitCode = 1;
}
