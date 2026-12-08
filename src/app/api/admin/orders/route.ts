import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users as usersTable } from "@/lib/db/schema";
import { getLocalUserById } from "@/lib/local-user-store";
import { formatCouponSelection, getCouponDiscount, parseCouponSelection } from "@/lib/coupons";
import { isFirstTimeCustomer } from "@/lib/server-data";
import { getOrders, saveOrder, updateOrderStatus } from "@/lib/server-data";
import type { AdminOrder } from "@/lib/server-data";

const isDev = process.env.NODE_ENV === "development";

async function auth() {
  const cookieStore = await cookies();
  return cookieStore.get("admin_token")?.value;
}

export async function GET() {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const orders = (await getOrders()).sort(
    (a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime(),
  );
  return NextResponse.json(orders);
}

export async function POST(req: Request) {
  try {
    return await createOrder(req);
  } catch (error) {
    console.error("Failed to save checkout order:", error);
    return NextResponse.json(
      { error: "We couldn't save your order. Please try again or contact support." },
      { status: 500 },
    );
  }
}

async function createOrder(req: Request) {
  // Public endpoint — called from cart/checkout
  const body = (await req.json()) as AdminOrder;
  if (!body.id || !Array.isArray(body.items)) {
    return NextResponse.json({ error: "id and items required" }, { status: 400 });
  }

  if (body.couponCode) {
    const codes = parseCouponSelection(body.couponCode);
    if (!codes) {
      return NextResponse.json({ error: "Invalid coupon code" }, { status: 400 });
    }

    const cookieStore = await cookies();
    const userId = cookieStore.get("kibana-user-id")?.value;
    if (!userId || body.user?.id !== userId) {
      return NextResponse.json({ error: "Please sign in to use this coupon" }, { status: 401 });
    }

    let firstOrder = false;
    if (codes.includes("WELCOME10")) {
      let userEmail: string | null;
      try {
        const [user] = await db
          .select({ email: usersTable.email })
          .from(usersTable)
          .where(eq(usersTable.id, userId))
          .limit(1);
        userEmail = user?.email ?? null;
      } catch (error) {
        if (!isDev) throw error;
        const localUser = await getLocalUserById(userId);
        userEmail = localUser?.email ?? null;
      }
      if (!userEmail && isDev) {
        const localUser = await getLocalUserById(userId);
        userEmail = localUser?.email ?? null;
      }
      if (!userEmail) {
        return NextResponse.json({ error: "Could not verify your account" }, { status: 401 });
      }
      firstOrder = await isFirstTimeCustomer(userId, userEmail);
    }
    const expectedDiscount = getCouponDiscount(codes, body.items, firstOrder);
    if (
      (codes.includes("WELCOME10") && !firstOrder) ||
      expectedDiscount <= 0 ||
      !Number.isInteger(body.couponDiscount) ||
      body.couponDiscount !== expectedDiscount
    ) {
      return NextResponse.json(
        { error: "This coupon is not valid for your order. Please refresh and try again." },
        { status: 400 },
      );
    }
    body.couponCode = formatCouponSelection(codes);
  } else if ((body.couponDiscount ?? 0) !== 0) {
    return NextResponse.json(
      { error: "A coupon code is required for this discount" },
      { status: 400 },
    );
  }

  await saveOrder({
    ...body,
    status: body.status ?? "pending",
    placedAt: body.placedAt ?? new Date().toISOString(),
  });
  return NextResponse.json({ success: true });
}

export async function PATCH(req: Request) {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, status } = await req.json();
  await updateOrderStatus(id, status);
  return NextResponse.json({ success: true });
}
