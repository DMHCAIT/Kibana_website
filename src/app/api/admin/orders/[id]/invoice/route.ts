import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getOrderById } from "@/lib/server-data";
import { generateOrderInvoice, invoiceFilename } from "@/lib/order-invoice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const cookieStore = await cookies();
  if (cookieStore.get("admin_token")?.value !== "authenticated") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  try {
    const order = await getOrderById(id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    const pdf = await generateOrderInvoice(order);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoiceFilename(order.id)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Failed to generate order invoice:", error);
    return NextResponse.json(
      { error: "Could not download the invoice. Please try again or contact support." },
      { status: 500 },
    );
  }
}
