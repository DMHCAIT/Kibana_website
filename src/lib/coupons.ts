export type CouponCode = "WELCOME10";

export type CouponItem = {
  price: number;
  quantity: number;
};

export function getCouponDiscount(
  code: CouponCode | null,
  items: CouponItem[],
  isFirstOrder: boolean,
): number {
  if (code !== "WELCOME10" || !isFirstOrder) return 0;

  const validItems = items.filter(
    (item) =>
      Number.isFinite(item.price) &&
      item.price >= 0 &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0,
  );
  const subtotal = validItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return Math.round(subtotal * 0.1);
}
