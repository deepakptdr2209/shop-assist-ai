
import type {
  ShopifyCsvProduct,
  ShopifyCsvVariant,
} from "./product-mapper.server";

type ShopifyProductStatus =
  | "ACTIVE"
  | "DRAFT"
  | "ARCHIVED"
  | "UNLISTED";

interface ShopifyFileInput {
  originalSource: string;
  contentType: "IMAGE";
  alt?: string;
}

interface ShopifyOptionInput {
  name: string;
  position: number;
  values: { name: string }[];
}

interface ShopifyInventoryQuantityInput {
  locationId: string;
  name: "available";
  quantity: number;
}

interface ShopifyVariantInput {
  optionValues: {
    optionName: string;
    name: string;
  }[];
  price: string;
  compareAtPrice?: string;
  sku?: string;
  barcode?: string;
  taxable?: boolean;
  taxCode?: string;
  inventoryPolicy?: "CONTINUE" | "DENY";
  inventoryItem?: {
    cost?: string;
    tracked?: boolean;
    requiresShipping?: boolean;
  };
  inventoryQuantities?: ShopifyInventoryQuantityInput[];
  file?: ShopifyFileInput;
}

export interface ShopifyProductSetInput {
  title: string;
  handle: string;
  descriptionHtml?: string;
  vendor?: string;
  productType?: string;
  status?: ShopifyProductStatus;
  tags?: string[];
  giftCard?: boolean;

  seo?: {
    title?: string;
    description?: string;
  };

  productOptions: ShopifyOptionInput[];
  variants: ShopifyVariantInput[];
  files?: ShopifyFileInput[];
}

export interface ShopifyProductMappingResult {
  identifier: {
    handle: string;
  };
  input: ShopifyProductSetInput;
  warnings: string[];
}

export interface ShopifyProductMappingOptions {
  inventoryLocationId?: string;
}

const OPTION_SLOTS = [
  {
    position: 1,
    nameKey: "option1",
  },
  {
    position: 2,
    nameKey: "option2",
  },
  {
    position: 3,
    nameKey: "option3",
  },
] as const;

function getField(
  row: Record<string, string>,
  field: string,
): string {
  return row[field]?.trim() ?? "";
}

function parseBoolean(value: string): boolean | undefined {
  if (!value) return undefined;

  const normalized = value.toLowerCase();

  if (normalized === "true") return true;
  if (normalized === "false") return false;

  return undefined;
}

function parseTags(value: string): string[] {
  if (!value) return [];

  return [
    ...new Set(
      value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

function getProductStatus(
  value: string,
): ShopifyProductStatus | undefined {
  const normalized = value.toUpperCase();

  if (
    ["ACTIVE", "DRAFT", "ARCHIVED", "UNLISTED"].includes(
      normalized,
    )
  ) {
    return normalized as ShopifyProductStatus;
  }

  return undefined;
}

function getOptionDefinitions(product: ShopifyCsvProduct) {
  return OPTION_SLOTS.flatMap((slot) => {
    const optionRows = product.variants.map((csvVariant) => {
      const option = csvVariant[slot.nameKey];

      return {
        name: option.name.trim(),
        value: option.value.trim(),
      };
    });

    const names = [
      ...new Set(
        optionRows
          .map((option) => option.name)
          .filter(Boolean),
      ),
    ];

    if (names.length > 1) {
      throw new Error(
        `Product "${product.title}" has inconsistent option names at position ${slot.position}.`,
      );
    }

    const name = names[0];

    if (!name) return [];

    const values = [
      ...new Set(
        optionRows
          .map((option) => option.value)
          .filter(Boolean),
      ),
    ];

    if (values.length === 0) {
      throw new Error(
        `Product "${product.title}" has no values for option "${name}".`,
      );
    }

    return [
      {
        name,
        position: slot.position,
        values: values.map((value) => ({ name: value })),
        slot,
      },
    ];
  });
}

function mapVariant(
  csvVariant: ShopifyCsvVariant,
  optionDefinitions: ReturnType<typeof getOptionDefinitions>,
  inventoryLocationId?: string,
): ShopifyVariantInput {
  const optionValues = optionDefinitions.map((definition) => {
    const option = csvVariant[definition.slot.nameKey];
    const value = option.value.trim();

    if (!value) {
      throw new Error(
        `CSV row ${csvVariant.rowNumber}: Missing value for option "${definition.name}".`,
      );
    }

    return {
      optionName: definition.name,
      name: value,
    };
  });

  if (optionValues.length === 0) {
    optionValues.push({
      optionName: "Title",
      name: "Default Title",
    });
  }

  const raw = csvVariant.raw;

  const inventoryItem: NonNullable<
    ShopifyVariantInput["inventoryItem"]
  > = {};

  const cost = getField(raw, "Cost per item");
  const tracker = getField(raw, "Inventory tracker").toLowerCase();

  const requiresShipping = parseBoolean(
    getField(raw, "Requires shipping"),
  );

  if (cost) {
    inventoryItem.cost = cost;
  }

  // Only Shopify-managed inventory is handled here.
  // Third-party inventory services must not be silently changed.
  if (tracker === "shopify") {
    inventoryItem.tracked = true;
  }

  if (requiresShipping !== undefined) {
    inventoryItem.requiresShipping = requiresShipping;
  }

  const policyValue = getField(
    raw,
    "Continue selling when out of stock",
  ).toUpperCase();

  const inventoryPolicy: "CONTINUE" | "DENY" | undefined =
    policyValue === "CONTINUE" || policyValue === "DENY"
      ? policyValue
      : undefined;

  const compareAtPrice = getField(raw, "Compare-at price");
  const sku = getField(raw, "SKU");
  const barcode = getField(raw, "Variant Barcodes");

  const taxable = parseBoolean(
    getField(raw, "Charge tax"),
  );

  const taxCode = getField(raw, "Tax code");

  const shopifyVariant: ShopifyVariantInput = {
    optionValues,
    price: getField(raw, "Price"),
  };

  if (compareAtPrice) {
    shopifyVariant.compareAtPrice = compareAtPrice;
  }

  if (sku) {
    shopifyVariant.sku = sku;
  }

  if (barcode) {
    shopifyVariant.barcode = barcode;
  }

  if (taxable !== undefined) {
    shopifyVariant.taxable = taxable;
  }

  if (taxCode) {
    shopifyVariant.taxCode = taxCode;
  }

  if (inventoryPolicy) {
    shopifyVariant.inventoryPolicy = inventoryPolicy;
  }

  if (Object.keys(inventoryItem).length > 0) {
    shopifyVariant.inventoryItem = inventoryItem;
  }

  // Shopify CSV Inventory quantity represents available stock.
  const rawInventoryQuantity = getField(raw, "Inventory quantity");

  if (rawInventoryQuantity && tracker === "shopify") {
    const quantity = Number(rawInventoryQuantity);

    if (!Number.isSafeInteger(quantity)) {
      throw new Error(
        `CSV row ${csvVariant.rowNumber}: Inventory quantity must be a valid integer.`,
      );
    }

    if (inventoryLocationId) {
      shopifyVariant.inventoryQuantities = [
        {
          locationId: inventoryLocationId,
          name: "available",
          quantity,
        },
      ];
    }
  }

  if (csvVariant.imageUrl) {
    shopifyVariant.file = {
      originalSource: csvVariant.imageUrl,
      contentType: "IMAGE",
    };
  }

  return shopifyVariant;
}

export function mapShopifyProduct(
  product: ShopifyCsvProduct,
  options: ShopifyProductMappingOptions = {},
): ShopifyProductMappingResult {
  const data = product.productData;

  const inventoryLocationId = options.inventoryLocationId?.trim();

  const optionDefinitions = getOptionDefinitions(product);

  const warnings: string[] = [];

  // Report inventory quantities that cannot safely be applied.
  for (const csvVariant of product.variants) {
    const rawInventoryQuantity = getField(
      csvVariant.raw,
      "Inventory quantity",
    );

    if (!rawInventoryQuantity) {
      continue;
    }

    const tracker = getField(
      csvVariant.raw,
      "Inventory tracker",
    ).toLowerCase();

    if (tracker !== "shopify") {
      warnings.push(
        `CSV row ${csvVariant.rowNumber}: Inventory quantity was not mapped because Inventory tracker is not set to "shopify".`,
      );
    } else if (!inventoryLocationId) {
      warnings.push(
        `CSV row ${csvVariant.rowNumber}: Inventory quantity was not mapped because no Shopify location was selected.`,
      );
    }
  }

  const productOptions: ShopifyOptionInput[] =
    optionDefinitions.length > 0
      ? optionDefinitions.map(
          ({ name, position, values }) => ({
            name,
            position,
            values,
          }),
        )
      : [
          {
            name: "Title",
            position: 1,
            values: [{ name: "Default Title" }],
          },
        ];

  const variants = product.variants.map((csvVariant) =>
    mapVariant(
      csvVariant,
      optionDefinitions,
      inventoryLocationId,
    ),
  );

  // Collect product-level and variant-specific images.
  const imageFiles = new Map<string, ShopifyFileInput>();

  const sortedImages = [...product.images].sort(
    (a, b) =>
      (a.position ?? Number.MAX_SAFE_INTEGER) -
      (b.position ?? Number.MAX_SAFE_INTEGER),
  );

  for (const image of sortedImages) {
    imageFiles.set(image.url, {
      originalSource: image.url,
      contentType: "IMAGE",
      alt: image.altText || undefined,
    });
  }

  for (const csvVariant of product.variants) {
    if (csvVariant.imageUrl) {
      if (!imageFiles.has(csvVariant.imageUrl)) {
        imageFiles.set(csvVariant.imageUrl, {
          originalSource: csvVariant.imageUrl,
          contentType: "IMAGE",
        });
      }
    }
  }

  const input: ShopifyProductSetInput = {
    title: product.title,
    handle: product.handle,
    productOptions,
    variants,
  };

  const description = getField(data, "Description");
  const vendor = getField(data, "Vendor");
  const productType = getField(data, "Type");
  const status = getProductStatus(getField(data, "Status"));
  const tags = parseTags(getField(data, "Tags"));
  const giftCard = parseBoolean(getField(data, "Gift card"));

  if (description) {
    input.descriptionHtml = description;
  }

  if (vendor) {
    input.vendor = vendor;
  }

  if (productType) {
    input.productType = productType;
  }

  if (status) {
    input.status = status;
  }

  if (tags.length > 0) {
    input.tags = tags;
  }

  if (giftCard !== undefined) {
    input.giftCard = giftCard;
  }

  const seoTitle = getField(data, "SEO title");
  const seoDescription = getField(data, "SEO description");

  if (seoTitle || seoDescription) {
    input.seo = {
      title: seoTitle || undefined,
      description: seoDescription || undefined,
    };
  }

  if (imageFiles.size > 0) {
    input.files = Array.from(imageFiles.values());
  }

  // Fields requiring additional Shopify operations or IDs.
  if (getField(data, "Product category")) {
    warnings.push(
      "Product category is not mapped yet. Shopify requires a taxonomy category ID.",
    );
  }

  if (
    getField(data, "Published on online store").toLowerCase() ===
    "true"
  ) {
    warnings.push(
      "Online Store publication requires a separate publication operation.",
    );
  }

  return {
    identifier: {
      handle: product.handle,
    },
    input,
    warnings,
  };
}
