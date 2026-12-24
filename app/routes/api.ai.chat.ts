
import { authenticate } from "../shopify.server";

interface PythonChatSuccess {
  success: true;
  reply: string;
}

interface PythonChatError {
  detail?: string;
  message?: string;
}

export async function action({ request }: {
  request: Request;
}) {
  // 1. Authenticate the request through Shopify Admin.
  // This route is for our authenticated embedded-app test,
  // not yet for public storefront visitors.
  const { session } = await authenticate.admin(request);

  // 2. Enforce the single configured development store.
  const configuredShop = process.env.SHOPIFY_SHOP_DOMAIN;

  if (!configuredShop) {
    return Response.json(
      {
        success: false,
        message: "SHOPIFY_SHOP_DOMAIN is not configured.",
      },
      { status: 500 },
    );
  }

  if (
    !session?.shop ||
    session.shop.toLowerCase() !== configuredShop.toLowerCase()
  ) {
    return Response.json(
      {
        success: false,
        message: "This store is not authorized to use ShopAssist AI.",
      },
      { status: 403 },
    );
  }

  // 3. Validate the HTTP method.
  if (request.method !== "POST") {
    return Response.json(
      {
        success: false,
        message: "Method not allowed.",
      },
      { status: 405 },
    );
  }

  // 4. Read and validate the customer message.
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json(
      {
        success: false,
        message: "Request body must be valid JSON.",
      },
      { status: 400 },
    );
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("message" in body) ||
    typeof body.message !== "string"
  ) {
    return Response.json(
      {
        success: false,
        message: "A valid message is required.",
      },
      { status: 400 },
    );
  }

  const message = body.message.trim();

  if (!message || message.length > 2000) {
    return Response.json(
      {
        success: false,
        message: "Message must contain between 1 and 2000 characters.",
      },
      { status: 400 },
    );
  }

  // 5. Read Python service configuration.
  const aiServiceUrl = process.env.AI_SERVICE_URL?.replace(/\/+$/, "");
  const chatToken = process.env.SHOPASSIST_AI_CHAT_TOKEN;

  if (!aiServiceUrl || !chatToken) {
    return Response.json(
      {
        success: false,
        message: "AI service configuration is missing.",
      },
      { status: 500 },
    );
  }

  // 6. Forward message to Python FastAPI.
  try {
    const aiResponse = await fetch(`${aiServiceUrl}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-shopassist-ai-token": chatToken,
      },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(65000),
    });

    let result: PythonChatSuccess | PythonChatError;

    try {
      result = await aiResponse.json();
    } catch {
      throw new Error("Python AI service returned invalid JSON.");
    }

    if (!aiResponse.ok) {
      const errorMessage =
        "detail" in result
          ? result.detail
          : "message" in result
            ? result.message
            : undefined;

      throw new Error(
        errorMessage ?? `Python AI service returned HTTP ${aiResponse.status}.`,
      );
    }

    if (
      !("success" in result) ||
      result.success !== true ||
      typeof result.reply !== "string"
    ) {
      throw new Error("Python AI service returned an invalid response.");
    }

    // 7. Return the AI response to the embedded frontend.
    return Response.json({
      success: true,
      reply: result.reply,
    });
  } catch (error) {
    console.error("ShopAssist AI chat bridge failed:", error);

    return Response.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Unable to connect to the AI service.",
      },
      { status: 502 },
    );
  }
}
