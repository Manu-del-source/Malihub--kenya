import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifySameOrigin } from "@/lib/csrf";
import { formatRetryAfter, rateLimit } from "@/lib/rate-limit";
import { logServerError } from "@/lib/safe-log";
import {
  InventoryServiceError,
  requestStockConfirmation,
} from "@/modules/inventory/service";

/**
 * `POST /api/products/[id]/stock-confirmation` — a buyer asks the seller to
 * confirm supplier availability before payment.
 *
 * The body carries nothing: identity comes from the session, the product id
 * from the path, and every rule (ACTIVE listing, supplier stock, unknown
 * count, one live request per buyer) is enforced server-side by
 * `requestStockConfirmation`. The request never unlocks checkout by itself —
 * only the seller's confirmation does.
 */

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const csrf = verifySameOrigin(request);
  if (csrf) return csrf;

  const user = (await getCurrentUser())?.user;
  if (!user) {
    return NextResponse.json({ success: false, error: "Sign in required." }, { status: 401 });
  }

  // A confirmation request notifies the seller, so it gets the same per-buyer
  // bound as order creation rather than an unbounded notification spigot.
  const limit = await rateLimit.orderCreate(user.id);
  if (!limit.success) {
    return NextResponse.json(
      {
        success: false,
        error: `Too many requests. Try again ${formatRetryAfter(limit.reset)}.`,
        code: "rate_limited",
      },
      { status: 429, headers: { "Retry-After": String(Math.ceil((limit.reset - Date.now()) / 1000)) } }
    );
  }

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });
  }

  try {
    const result = await requestStockConfirmation(prisma, { productId: id, buyerId: user.id });
    return NextResponse.json({ success: true, data: result }, {
      status: result.state === "requested" ? 201 : 200,
    });
  } catch (error) {
    if (error instanceof InventoryServiceError) {
      const status =
        error.code === "not_found" ? 404 : error.code === "forbidden" ? 403 : 409;
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status }
      );
    }
    logServerError("POST /api/products/[id]/stock-confirmation failed", error);
    return NextResponse.json(
      { success: false, error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
