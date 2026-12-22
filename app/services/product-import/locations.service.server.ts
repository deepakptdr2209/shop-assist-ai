
import type { authenticate } from "../../shopify.server";

type ShopifyAdmin = Awaited<
  ReturnType<typeof authenticate.admin>
>["admin"];

export interface ShopifyLocation {
  id: string;
  name: string;
  formattedAddress: string;
}

interface LocationsGraphQLResponse {
  errors?: Array<{ message: string }>;
  data?: {
    locations: {
      nodes: Array<{
        id: string;
        name: string;
        address: {
          formatted: string[];
        };
      }>;
      pageInfo: {
        hasNextPage: boolean;
        endCursor: string | null;
      };
    };
  };
}

const LOCATIONS_QUERY = `#graphql
  query ProductImportLocations($first: Int!, $after: String) {
    locations(first: $first, after: $after) {
      nodes {
        id
        name
        address {
          formatted
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

export async function getShopifyLocations(
  admin: ShopifyAdmin,
): Promise<ShopifyLocation[]> {
  const locations: ShopifyLocation[] = [];
  let after: string | null = null;
  let hasNextPage = true;

  while (hasNextPage) {
    const response = await admin.graphql(LOCATIONS_QUERY, {
      variables: {
        first: 100,
        after,
      },
    });

    if (!response.ok) {
      throw new Error(
        `Shopify locations request failed: ${response.status} ${response.statusText}`,
      );
    }

    const result =
      (await response.json()) as LocationsGraphQLResponse;

    if (result.errors?.length) {
      throw new Error(
        result.errors.map((error) => error.message).join("; "),
      );
    }

    const connection = result.data?.locations;

    if (!connection) {
      throw new Error(
        "Shopify did not return location information.",
      );
    }

    for (const location of connection.nodes) {
      locations.push({
        id: location.id,
        name: location.name,
        formattedAddress: location.address.formatted.join(", "),
      });
    }

    hasNextPage = connection.pageInfo.hasNextPage;
    after = connection.pageInfo.endCursor;

    if (hasNextPage && !after) {
      throw new Error(
        "Shopify returned another location page without a cursor.",
      );
    }
  }

  return locations;
}
