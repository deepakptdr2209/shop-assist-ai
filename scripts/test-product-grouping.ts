
import { readFileSync } from "node:fs";

import { parseProductCsv } from "../app/services/product-import/csv-parser.server";

import { validateProductCsv } from "../app/services/product-import/csv-validator.server";

import { groupProductRows } from "../app/services/product-import/product-mapper.server";

const filePath = process.argv[2] ?? "./product_template.csv";

try {
  const content = readFileSync(filePath, "utf-8");

  const parsed = parseProductCsv(content);

  const validation = validateProductCsv(parsed);

  if (!validation.isValid) {
    console.error("CSV validation failed.");
    console.table(validation.errors);
    process.exitCode = 1;
  } else {
    const products = groupProductRows(parsed);

    console.log("\n========== PRODUCT GROUPING ==========\n");

    console.log("Total CSV rows:", parsed.rows.length);
    console.log("Total products:", products.length);

    for (const product of products) {
      console.log("\nProduct:", product.title);
      console.log("Handle:", product.handle);
      console.log("Variants:", product.variants.length);
      console.log("Images:", product.images.length);
      console.log("Source rows:", product.sourceRows);
    }

    console.log("\n======================================\n");
  }
} catch (error) {
  console.error(
    "Grouping failed:",
    error instanceof Error ? error.message : error,
  );

  process.exitCode = 1;
}
