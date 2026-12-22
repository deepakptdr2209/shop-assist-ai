
import { parse } from "csv-parse/sync";

export type ShopifyCsvRow = Record<string, string>;

export interface ParsedCsvRecord {
  recordNumber: number;
  values: ShopifyCsvRow;
}

export interface ParsedShopifyCsv {
  headers: string[];
  rows: ParsedCsvRecord[];
}

export class CsvParserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvParserError";
  }
}

// Supports both current Shopify headers and legacy Shopify headers.
const HEADER_ALIASES: Record<string, string> = {
  "title": "Title",
  "url handle": "URL handle",
  "handle": "URL handle",

  "description": "Description",
  "body (html)": "Description",

  "vendor": "Vendor",
  "product category": "Product category",
  "type": "Type",
  "product type": "Type",
  "tags": "Tags",

  "published on online store": "Published on online store",
  "published": "Published on online store",

  "option1 name": "Option1 name",
  "option1 value": "Option1 value",
  "option1 linked to": "Option1 Linked To",

  "option2 name": "Option2 name",
  "option2 value": "Option2 value",
  "option2 linked to": "Option2 Linked To",

  "option3 name": "Option3 name",
  "option3 value": "Option3 value",
  "option3 linked to": "Option3 Linked To",

  "sku": "SKU",
  "variant sku": "SKU",

  "variant barcodes": "Variant Barcodes",
  "variant barcode": "Variant Barcodes",

  "price": "Price",
  "variant price": "Price",

  "compare-at price": "Compare-at price",
  "variant compare-at price": "Compare-at price",

  "cost per item": "Cost per item",

  "inventory tracker": "Inventory tracker",
  "variant inventory tracker": "Inventory tracker",

  "inventory quantity": "Inventory quantity",
  "variant inventory qty": "Inventory quantity",

  "continue selling when out of stock": "Continue selling when out of stock",
  "variant inventory policy": "Continue selling when out of stock",

  "fulfillment service": "Fulfillment service",
  "variant fulfillment service": "Fulfillment service",

  "weight value (grams)": "Weight value (grams)",
  "variant grams": "Weight value (grams)",

  "requires shipping": "Requires shipping",
  "variant requires shipping": "Requires shipping",

  "charge tax": "Charge tax",
  "variant taxable": "Charge tax",

  "tax code": "Tax code",
  "variant tax code": "Tax code",

  "product image url": "Product image URL",
  "image src": "Product image URL",

  "image position": "Image position",
  "image alt text": "Image alt text",

  "variant image url": "Variant image URL",
  "variant image": "Variant image URL",

  "gift card": "Gift card",
  "seo title": "SEO title",
  "seo description": "SEO description",
};

function normalizeHeader(header: string): string {
  const normalized = header.trim().replace(/\s+/g, " ").toLowerCase();

  return HEADER_ALIASES[normalized] ?? header.trim();
}

export function parseProductCsv(
  csvContent: string,
): ParsedShopifyCsv {
  if (!csvContent.trim()) {
    throw new CsvParserError("CSV file is empty.");
  }

  let records: string[][];

  // 1. Parse CSV content.
  try {
    records = parse(csvContent, {
      bom: true,
      skip_empty_lines: true,
      relax_column_count: false,
      trim: false,
    }) as string[][];
  } catch (error) {
    throw new CsvParserError(
      error instanceof Error
        ? `CSV parsing failed: ${error.message}`
        : "Unable to parse CSV file.",
    );
  }

  if (records.length < 2) {
    throw new CsvParserError(
      "CSV must contain headers and at least one data row.",
    );
  }

  // 2. Normalize headers.
  const headers = records[0].map(normalizeHeader);

  if (headers.some((header) => !header)) {
    throw new CsvParserError(
      "CSV contains an empty column header.",
    );
  }

  // 3. Reject duplicate headers after normalization.
  if (new Set(headers).size !== headers.length) {
    throw new CsvParserError(
      "CSV contains duplicate columns. Check whether both legacy and current Shopify column names are present.",
    );
  }

  // 4. Validate required columns.
  const requiredHeaders = [
    "Title",
    "URL handle",
    "Price",
  ];

  const missingHeaders = requiredHeaders.filter(
    (header) => !headers.includes(header),
  );

  if (missingHeaders.length > 0) {
    throw new CsvParserError(
      `Missing required columns: ${missingHeaders.join(", ")}`,
    );
  }

  // 5. Convert records into objects.
  const rows: ParsedCsvRecord[] = [];

  records.slice(1).forEach((record, index) => {
    if (record.every((value) => !value.trim())) {
      return;
    }

    const values: ShopifyCsvRow = {};

    headers.forEach((header, columnIndex) => {
      values[header] = record[columnIndex] ?? "";
    });

    rows.push({
      recordNumber: index + 2,
      values,
    });
  });

  if (rows.length === 0) {
    throw new CsvParserError(
      "CSV does not contain any product data.",
    );
  }

  return {
    headers,
    rows,
  };
}
