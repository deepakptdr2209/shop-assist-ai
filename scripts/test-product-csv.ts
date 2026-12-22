// import { readFileSync } from "node:fs";
// import { parseProductCsv } from "../app/services/product-import/csv-parser.server";

// const filePath = process.argv[2] ?? "./product_template.csv";

// try {
//   const csvContent = readFileSync(filePath, "utf-8");

//   const result = parseProductCsv(csvContent);

//   console.log("\nCSV parsing successful!");
//   console.log("-----------------------");
//   console.log("Total columns:", result.headers.length);
//   console.log("Total rows:", result.rows.length);

//   console.log("\nFirst row:");
//   console.log(result.rows[0]);

//   console.log("\nFirst product title:");
//   console.log(result.rows[0].values["Title"]);

// } catch (error) {
//   console.error("\nCSV parsing failed:");

//   console.error(
//     error instanceof Error ? error.message : error,
//   );

//   process.exitCode = 1;
// }


import { readFileSync } from "node:fs";

import { parseProductCsv } from "../app/services/product-import/csv-parser.server";

import { validateProductCsv } from "../app/services/product-import/csv-validator.server";

const filePath = process.argv[2] ?? "./product_template.csv";

try {
  const csvContent = readFileSync(filePath, "utf-8");

  // Step 1: Parse CSV.
  const parsedCsv = parseProductCsv(csvContent);

  // Step 2: Validate parsed records.
  const result = validateProductCsv(parsedCsv);

  console.log("\n========== CSV VALIDATION ==========\n");

  console.log("Total rows:", result.totalRows);
  console.log("Valid rows:", result.validRows.length);
  console.log("Invalid rows:", result.invalidRows.length);
  console.log("Total errors:", result.errors.length);
  console.log("Total warnings:", result.warnings.length);
  console.log("Is valid:", result.isValid);

  if (result.errors.length > 0) {
    console.log("\n========== ERRORS ==========\n");

    console.table(result.errors);
  }

  if (result.warnings.length > 0) {
    console.log("\n========== WARNINGS ==========\n");

    console.table(result.warnings);
  }

  console.log("\n====================================\n");
} catch (error) {
  console.error(
    "CSV processing failed:",
    error instanceof Error ? error.message : error,
  );

  process.exitCode = 1;
}
