export type CouponCode = "WELCOME10" | "B2G1";

export type CouponItem = {
  price: number;
  quantity: number;
};

export function getCouponDiscount(
  code: CouponCode | null,
  items: CouponItem[],
  isFirstOrder: boolean,
): number {
  if (!code) return 0;

  const validItems = items.filter(
    (item) =>
      Number.isFinite(item.price) &&
      item.price >= 0 &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0,
  );
  const subtotal = validItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  if (code === "WELCOME10") {
    return isFirstOrder ? Math.round(subtotal * 0.1) : 0;
  }

  const unitCount = validItems.reduce((sum, item) => sum + item.quantity, 0);
  if (unitCount < 3) return 0;

  return Math.min(...validItems.map((item) => item.price));
}
