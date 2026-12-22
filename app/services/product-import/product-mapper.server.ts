
import type {
  ParsedShopifyCsv,
  ParsedCsvRecord,
  ShopifyCsvRow,
} from "./csv-parser.server";

export interface ShopifyCsvVariant {
  rowNumber: number;
  sku: string;
  barcode: string;
  option1: {
    name: string;
    value: string;
    linkedTo: string;
  };
  option2: {
    name: string;
    value: string;
    linkedTo: string;
  };
  option3: {
    name: string;
    value: string;
    linkedTo: string;
  };
  price: string;
  compareAtPrice: string;
  imageUrl: string;
  raw: ShopifyCsvRow;
}

export interface ShopifyCsvImage {
  rowNumber: number;
  url: string;
  position: number | null;
  altText: string;
}

export interface ShopifyCsvProduct {
  handle: string;
  title: string;
  productData: ShopifyCsvRow;
  variants: ShopifyCsvVariant[];
  images: ShopifyCsvImage[];
  sourceRows: number[];
}

const VARIANT_FIELDS = [
  "SKU",
  "Variant Barcodes",
  "Option1 name",
  "Option1 value",
  "Option2 name",
  "Option2 value",
  "Option3 name",
  "Option3 value",
  "Price",
  "Compare-at price",
  "Cost per item",
  "Inventory tracker",
  "Inventory quantity",
  "Weight value (grams)",
  "Requires shipping",
  "Fulfillment service",
  "Variant image URL",
];

function hasVariantData(row: ShopifyCsvRow): boolean {
  return VARIANT_FIELDS.some(
    (field) => Boolean(row[field]?.trim()),
  );
}

function createVariant(
  record: ParsedCsvRecord,
): ShopifyCsvVariant {
  const row = record.values;

  return {
    rowNumber: record.recordNumber,

    sku: row["SKU"] ?? "",
    barcode: row["Variant Barcodes"] ?? "",

    option1: {
      name: row["Option1 name"] ?? "",
      value: row["Option1 value"] ?? "",
      linkedTo: row["Option1 Linked To"] ?? "",
    },

    option2: {
      name: row["Option2 name"] ?? "",
      value: row["Option2 value"] ?? "",
      linkedTo: row["Option2 Linked To"] ?? "",
    },

    option3: {
      name: row["Option3 name"] ?? "",
      value: row["Option3 value"] ?? "",
      linkedTo: row["Option3 Linked To"] ?? "",
    },

    price: row["Price"] ?? "",
    compareAtPrice: row["Compare-at price"] ?? "",
    imageUrl: row["Variant image URL"] ?? "",

    // Preserve all original variant columns.
    raw: row,
  };
}

function createImage(
  record: ParsedCsvRecord,
): ShopifyCsvImage | null {
  const row = record.values;
  const url = row["Product image URL"]?.trim();

  if (!url) return null;

  const rawPosition = row["Image position"]?.trim();

  return {
    rowNumber: record.recordNumber,
    url,
    position: rawPosition ? Number(rawPosition) : null,
    altText: row["Image alt text"] ?? "",
  };
}

export function groupProductRows(
  csv: ParsedShopifyCsv,
): ShopifyCsvProduct[] {
  const products = new Map<string, ShopifyCsvProduct>();

  for (const record of csv.rows) {
    const row = record.values;

    const handle = row["URL handle"]?.trim() ?? "";
    const title = row["Title"]?.trim() ?? "";

    if (!handle) {
      throw new Error(
        `CSV row ${record.recordNumber}: Missing product handle.`,
      );
    }

    let product = products.get(handle);

    // A non-empty title starts a new product.
    if (title) {
      if (product) {
        throw new Error(
          `CSV row ${record.recordNumber}: Duplicate product declaration for handle "${handle}".`,
        );
      }

      product = {
        handle,
        title,
        productData: { ...row },
        variants: [],
        images: [],
        sourceRows: [],
      };

      products.set(handle, product);
    }

    // Continuation rows must belong to an existing product.
    if (!product) {
      throw new Error(
        `CSV row ${record.recordNumber}: No product found for handle "${handle}".`,
      );
    }

    product.sourceRows.push(record.recordNumber);

    // Extract variant data.
    if (hasVariantData(row)) {
      product.variants.push(createVariant(record));
    }

    // Extract product image data.
    const image = createImage(record);

    if (image) {
      const alreadyExists = product.images.some(
        (existing) =>
          existing.url === image.url &&
          existing.position === image.position,
      );

      if (!alreadyExists) {
        product.images.push(image);
      }
    }
  }

  return Array.from(products.values());
}
