
import type {
  ParsedShopifyCsv,
  ParsedCsvRecord,
} from "./csv-parser.server";

export type ValidationSeverity = "error" | "warning";

export interface CsvValidationIssue {
  rowNumber: number;
  column: string;
  message: string;
  severity: ValidationSeverity;
}

export interface CsvValidationResult {
  totalRows: number;
  validRows: ParsedCsvRecord[];
  invalidRows: ParsedCsvRecord[];
  errors: CsvValidationIssue[];
  warnings: CsvValidationIssue[];
  isValid: boolean;
}

const VARIANT_FIELDS = [
  "SKU",
  "Variant Barcodes",
  "Option1 value",
  "Option2 value",
  "Option3 value",
  "Price",
  "Compare-at price",
  "Cost per item",
  "Inventory quantity",
  "Inventory tracker",
  "Weight value (grams)",
  "Variant image URL",
];

const DECIMAL_FIELDS = [
  "Price",
  "Compare-at price",
  "Cost per item",
  "Unit price total measure",
  "Unit price base measure",
  "Weight value (grams)",
  "Packed product length",
  "Packed product width",
  "Packed product height",
];

const BOOLEAN_FIELDS = [
  "Published on online store",
  "Charge tax",
  "Requires shipping",
  "Gift card",
  "Google Shopping / Custom product",
];

const VALID_STATUSES = ["active", "draft", "archived"];

function hasValue(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

function isValidNumber(value: string): boolean {
  if (!value.trim()) return false;

  const number = Number(value);

  return Number.isFinite(number) && number >= 0;
}

function isValidInteger(value: string): boolean {
  if (!value.trim()) return false;

  return Number.isInteger(Number(value));
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateProductCsv(
  csv: ParsedShopifyCsv,
): CsvValidationResult {
  const errors: CsvValidationIssue[] = [];
  const warnings: CsvValidationIssue[] = [];

  const seenHandles = new Set<string>();
  const seenSkus = new Map<string, number>();

  const invalidRowNumbers = new Set<number>();

  function addIssue(
    rowNumber: number,
    column: string,
    message: string,
    severity: ValidationSeverity = "error",
  ) {
    const issue: CsvValidationIssue = {
      rowNumber,
      column,
      message,
      severity,
    };

    if (severity === "error") {
      errors.push(issue);
      invalidRowNumbers.add(rowNumber);
    } else {
      warnings.push(issue);
    }
  }

  for (const record of csv.rows) {
    const { recordNumber, values } = record;

    const handle = values["URL handle"]?.trim() ?? "";
    const title = values["Title"]?.trim() ?? "";

    // 1. Every row must belong to a product.
    if (!handle) {
      addIssue(
        recordNumber,
        "URL handle",
        "Product URL handle is required.",
      );
    }

    const isFirstProductRow =
      handle !== "" && !seenHandles.has(handle);

    if (handle) {
      seenHandles.add(handle);
    }

    // 2. The first row of each product must have a title.
    // Subsequent rows can represent its variants or images.
    if (isFirstProductRow && !title) {
      addIssue(
        recordNumber,
        "Title",
        "The first row of a product must have a title.",
      );
    }

    // 3. Check whether this row contains variant data.
    const isVariantRow = VARIANT_FIELDS.some((field) =>
      hasValue(values[field]),
    );

    if (isVariantRow) {
      const price = values["Price"] ?? "";

      if (!hasValue(price)) {
        addIssue(
          recordNumber,
          "Price",
          "Price is required for a variant row.",
        );
      }
    }

    // 4. Validate numeric fields.
    for (const field of DECIMAL_FIELDS) {
      const value = values[field]?.trim();

      if (value && !isValidNumber(value)) {
        addIssue(
          recordNumber,
          field,
          `${field} must be a valid non-negative number.`,
        );
      }
    }

    // 5. Validate inventory quantity.
    const quantity = values["Inventory quantity"]?.trim();

    if (quantity && !isValidInteger(quantity)) {
      addIssue(
        recordNumber,
        "Inventory quantity",
        "Inventory quantity must be an integer.",
      );
    }

    // 6. Validate image positions.
    const imagePosition = values["Image position"]?.trim();

    if (imagePosition) {
      const position = Number(imagePosition);

      if (!Number.isInteger(position) || position < 1) {
        addIssue(
          recordNumber,
          "Image position",
          "Image position must be a positive integer.",
        );
      }
    }

    // 7. Validate image URLs.
    for (const field of [
      "Product image URL",
      "Variant image URL",
    ]) {
      const imageUrl = values[field]?.trim();

      if (imageUrl && !isValidHttpUrl(imageUrl)) {
        addIssue(
          recordNumber,
          field,
          `${field} must be a valid HTTP or HTTPS URL.`,
        );
      }
    }

    // 8. Validate boolean fields.
    for (const field of BOOLEAN_FIELDS) {
      const value = values[field]?.trim().toLowerCase();

      if (value && !["true", "false"].includes(value)) {
        addIssue(
          recordNumber,
          field,
          `${field} must be TRUE or FALSE.`,
        );
      }
    }

    // 9. Validate product status.
    const status = values["Status"]?.trim().toLowerCase();

    if (status && !VALID_STATUSES.includes(status)) {
      addIssue(
        recordNumber,
        "Status",
        "Status must be Active, Draft, or Archived.",
      );
    }

    // 10. Check duplicate SKUs.
    const sku = values["SKU"]?.trim();

    if (sku) {
      const previousRow = seenSkus.get(sku);

      if (previousRow !== undefined) {
        addIssue(
          recordNumber,
          "SKU",
          `SKU "${sku}" also appears on CSV row ${previousRow}.`,
          "warning",
        );
      } else {
        seenSkus.set(sku, recordNumber);
      }
    }
  }

  const validRows = csv.rows.filter(
    (record) => !invalidRowNumbers.has(record.recordNumber),
  );

  const invalidRows = csv.rows.filter(
    (record) => invalidRowNumbers.has(record.recordNumber),
  );

  return {
    totalRows: csv.rows.length,
    validRows,
    invalidRows,
    errors,
    warnings,
    isValid: errors.length === 0,
  };
}
