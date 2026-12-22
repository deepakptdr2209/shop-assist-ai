
import { useState } from "react";
import type { CSSProperties, ChangeEvent } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";

import { authenticate } from "../shopify.server";

import {
  getShopifyLocations,
} from "../services/product-import/locations.service.server";

// --------------------------------------------------
// Types
// --------------------------------------------------

interface ShopifyLocation {
  id: string;
  name: string;
  formattedAddress: string;
}

interface ProductPreview {
  title: string;
  handle: string;
  vendor: string;
  status: string;
  variantsCount: number;
  imagesCount: number;
  warnings: string[];
}

interface ValidationIssue {
  rowNumber: number;
  column: string;
  message: string;
  severity?: string;
}

interface PreviewSummary {
  totalRows: number;
  totalProducts: number;
  totalVariants: number;
  totalImages: number;
  hasInventoryQuantities: boolean;
}

type PreviewResponse =
  | {
      success: true;
      stage: "preview";
      message: string;
      summary: PreviewSummary;
      products: ProductPreview[];
    }
  | {
      success: false;
      message: string;
      errors?: ValidationIssue[];
      warnings?: ValidationIssue[];
    };

interface ImportItemResult {
  title: string;
  handle: string;
  status: "imported" | "failed";
  productId?: string;
  variantsCount: number;
  warnings: string[];
  errors: string[];
}

interface ImportResponse {
  success: boolean;
  stage?: string;
  message: string;
  summary?: {
    totalProducts: number;
    importedProducts: number;
    failedProducts: number;
    totalVariants: number;
  };
  results?: ImportItemResult[];
}

// --------------------------------------------------
// Loader
// --------------------------------------------------

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);

  const locations = await getShopifyLocations(admin);

  return { locations };
}

// --------------------------------------------------
// Styles
// --------------------------------------------------

const cellStyle: CSSProperties = {
  padding: "12px",
  borderBottom: "1px solid #e5e5e5",
  textAlign: "left",
};

const cardStyle: CSSProperties = {
  padding: 24,
  border: "1px solid #ddd",
  borderRadius: 10,
  background: "#fff",
  marginTop: 24,
};

const buttonStyle: CSSProperties = {
  marginTop: 20,
  padding: "12px 20px",
  background: "#008060",
  color: "#fff",
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
};

const summaryGridStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
  gap: 16,
  marginTop: 24,
};

const errorStyle: CSSProperties = {
  ...cardStyle,
  background: "#fff5f5",
  borderColor: "#e5aaaa",
};

const warningStyle: CSSProperties = {
  ...cardStyle,
  background: "#fff9e8",
  borderColor: "#e8d49a",
};

const successStyle: CSSProperties = {
  ...cardStyle,
  background: "#effaf2",
  borderColor: "#a4d8b0",
};

// --------------------------------------------------
// Component
// --------------------------------------------------

export default function ImportProduct() {
  const { locations } = useLoaderData<typeof loader>();

  const previewFetcher = useFetcher<PreviewResponse>();
  const importFetcher = useFetcher<ImportResponse>();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewedFile, setPreviewedFile] = useState<File | null>(null);
  const [importedFile, setImportedFile] = useState<File | null>(null);

  const [confirmUpsert, setConfirmUpsert] = useState(false);

  const [selectedLocationId, setSelectedLocationId] = useState(
    locations.length === 1 ? locations[0].id : "",
  );

  const isPreviewing = previewFetcher.state !== "idle";
  const isImporting = importFetcher.state !== "idle";

  const preview = previewFetcher.data;
  const importResult = importFetcher.data;

  const showPreview =
    previewFetcher.state === "idle" &&
    preview?.success === true &&
    previewedFile === selectedFile &&
    selectedFile !== null;

  const requiresInventoryLocation =
    showPreview &&
    preview?.success === true &&
    preview.summary.hasInventoryQuantities;

  const showImportResult =
    importFetcher.state === "idle" &&
    importResult !== undefined &&
    importedFile === selectedFile;

  // ------------------------------------------------
  // File selection
  // ------------------------------------------------

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.currentTarget.files?.[0] ?? null;

    setSelectedFile(file);
    setPreviewedFile(null);
    setImportedFile(null);
    setConfirmUpsert(false);

    setSelectedLocationId(
      locations.length === 1 ? locations[0].id : "",
    );
  }

  // ------------------------------------------------
  // Import products
  // ------------------------------------------------

  function handleImport() {
    if (!selectedFile || !showPreview || !confirmUpsert) {
      return;
    }

    if (requiresInventoryLocation && !selectedLocationId) {
      return;
    }

    const formData = new FormData();

    formData.append("file", selectedFile);
    formData.append("confirmUpsert", "true");

    // Send the selected Shopify inventory location.
    if (requiresInventoryLocation) {
      formData.append("inventoryLocationId", selectedLocationId);
    }

    setImportedFile(selectedFile);

    importFetcher.submit(formData, {
      method: "post",
      action: "/app/product-import/import",
      encType: "multipart/form-data",
    });
  }

  const importDisabled =
    !selectedFile ||
    !showPreview ||
    !confirmUpsert ||
    isImporting ||
    (requiresInventoryLocation && !selectedLocationId);

  // ------------------------------------------------
  // Render
  // ------------------------------------------------

  return (
    <main
      style={{
        padding: "32px",
        maxWidth: "1200px",
        margin: "0 auto",
      }}
    >
      <h1>Import Products</h1>

      <p style={{ color: "#666" }}>
        Upload your Shopify product CSV, review the products,
        and import them into your store.
      </p>

      {/* CSV Upload */}

      <section style={cardStyle}>
        <h2>Upload CSV</h2>

        <previewFetcher.Form
          method="post"
          action="/app/product-import/upload"
          encType="multipart/form-data"
          onSubmit={() => {
            setPreviewedFile(selectedFile);
            setImportedFile(null);
            setConfirmUpsert(false);
          }}
        >
          <label
            htmlFor="product-csv"
            style={{
              display: "block",
              fontWeight: 600,
              marginBottom: 12,
            }}
          >
            Select Shopify product CSV
          </label>

          <input
            id="product-csv"
            name="file"
            type="file"
            accept=".csv,text/csv"
            required
            disabled={isPreviewing || isImporting}
            onChange={handleFileChange}
          />

          <p style={{ color: "#777", fontSize: 13 }}>
            Shopify CSV format supported. Maximum file size: 5 MB.
          </p>

          <button
            type="submit"
            disabled={!selectedFile || isPreviewing || isImporting}
            style={buttonStyle}
          >
            {isPreviewing ? "Processing CSV..." : "Upload and Preview"}
          </button>
        </previewFetcher.Form>
      </section>

      {/* Preview Error */}

      {preview &&
        previewFetcher.state === "idle" &&
        !preview.success &&
        previewedFile === selectedFile && (
          <section style={errorStyle}>
            <h2>CSV Processing Failed</h2>

            <p>{preview.message}</p>

            {preview.errors?.map((error, index) => (
              <p key={`${error.rowNumber}-${index}`}>
                Row {error.rowNumber}, {error.column}: {error.message}
              </p>
            ))}
          </section>
        )}

      {/* Preview Results */}

      {showPreview && preview?.success && (
        <>
          {/* Summary */}

          <section style={summaryGridStyle}>
            <SummaryCard
              label="CSV Rows"
              value={preview.summary.totalRows}
            />

            <SummaryCard
              label="Products"
              value={preview.summary.totalProducts}
            />

            <SummaryCard
              label="Variants"
              value={preview.summary.totalVariants}
            />

            <SummaryCard
              label="Images"
              value={preview.summary.totalImages}
            />
          </section>

          {/* Inventory Location */}

          {requiresInventoryLocation && (
            <section style={cardStyle}>
              <h2>Inventory Location</h2>

              <p>
                Your CSV contains inventory quantities.
                Select the Shopify location where these quantities
                should be assigned.
              </p>

              <label htmlFor="inventory-location">
                Shopify Location
              </label>

              <select
                id="inventory-location"
                value={selectedLocationId}
                onChange={(event) =>
                  setSelectedLocationId(event.target.value)
                }
                disabled={isImporting}
                style={{
                  display: "block",
                  width: "100%",
                  maxWidth: "500px",
                  padding: "12px",
                  marginTop: "10px",
                }}
              >
                <option value="">Select a location</option>

                {locations.map((location: ShopifyLocation) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                    {location.formattedAddress
                      ? ` — ${location.formattedAddress}`
                      : ""}
                  </option>
                ))}
              </select>

              {locations.length === 0 && (
                <p>No active Shopify locations were found.</p>
              )}
            </section>
          )}

          {/* Product Preview */}

          <section style={cardStyle}>
            <h2>Product Preview</h2>

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                }}
              >
                <thead>
                  <tr>
                    {[
                      "Product",
                      "Handle",
                      "Vendor",
                      "Status",
                      "Variants",
                      "Images",
                    ].map((heading) => (
                      <th key={heading} style={cellStyle}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {preview.products.map((product) => (
                    <tr key={product.handle}>
                      <td style={cellStyle}>{product.title}</td>
                      <td style={cellStyle}>{product.handle}</td>
                      <td style={cellStyle}>{product.vendor || "-"}</td>
                      <td style={cellStyle}>{product.status}</td>
                      <td style={cellStyle}>{product.variantsCount}</td>
                      <td style={cellStyle}>{product.imagesCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mapping Warnings */}

          {preview.products.some(
            (product) => product.warnings.length > 0,
          ) && (
            <section style={warningStyle}>
              <h3>Import Warnings</h3>

              {preview.products.map((product) =>
                product.warnings.length > 0 ? (
                  <div key={product.handle}>
                    <strong>{product.title}</strong>

                    <ul>
                      {product.warnings.map((warning, index) => (
                        <li key={index}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
            </section>
          )}

          {/* Update Confirmation */}

          <section style={warningStyle}>
            <h3>Before importing</h3>

            <p>
              Products are matched by URL handle. If a product already
              exists, Shopify updates it. The supplied variants list
              replaces the existing variants list for that product.
            </p>

            <label
              style={{
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
              }}
            >
              <input
                type="checkbox"
                checked={confirmUpsert}
                onChange={(event) =>
                  setConfirmUpsert(event.target.checked)
                }
                disabled={isImporting}
              />

              <span>
                I understand that products with matching handles may
                be updated and their variants replaced.
              </span>
            </label>

            <button
              type="button"
              onClick={handleImport}
              disabled={importDisabled}
              style={{
                ...buttonStyle,
                opacity: importDisabled ? 0.6 : 1,
                cursor: importDisabled ? "not-allowed" : "pointer",
              }}
            >
              {isImporting
                ? "Importing products..."
                : "Import Products to Shopify"}
            </button>

            {requiresInventoryLocation && !selectedLocationId && (
              <p style={{ color: "#b45309" }}>
                Select an inventory location before importing.
              </p>
            )}
          </section>
        </>
      )}

      {/* Import Results */}

      {showImportResult && importResult && (
        <section
          style={importResult.success ? successStyle : warningStyle}
        >
          <h2>
            {importResult.success
              ? "Import completed successfully"
              : "Import completed with errors"}
          </h2>

          <p>{importResult.message}</p>

          {importResult.summary && (
            <section style={summaryGridStyle}>
              <SummaryCard
                label="Total Products"
                value={importResult.summary.totalProducts}
              />

              <SummaryCard
                label="Imported"
                value={importResult.summary.importedProducts}
              />

              <SummaryCard
                label="Failed"
                value={importResult.summary.failedProducts}
              />

              <SummaryCard
                label="Total Variants"
                value={importResult.summary.totalVariants}
              />
            </section>
          )}

          {importResult.results && (
            <div style={{ overflowX: "auto", marginTop: 20 }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                }}
              >
                <thead>
                  <tr>
                    {[
                      "Product",
                      "Handle",
                      "Variants",
                      "Status",
                      "Details",
                    ].map((heading) => (
                      <th key={heading} style={cellStyle}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {importResult.results.map((item) => (
                    <tr key={item.handle}>
                      <td style={cellStyle}>{item.title}</td>
                      <td style={cellStyle}>{item.handle}</td>
                      <td style={cellStyle}>{item.variantsCount}</td>
                      <td style={cellStyle}>{item.status}</td>
                      <td style={cellStyle}>
                        {item.errors.length > 0
                          ? item.errors.join("; ")
                          : item.productId ?? "Imported"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

// --------------------------------------------------
// Summary Card
// --------------------------------------------------

function SummaryCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div style={cardStyle}>
      <p style={{ color: "#666", margin: 0 }}>{label}</p>
      <h2 style={{ marginBottom: 0 }}>{value}</h2>
    </div>
  );
}
