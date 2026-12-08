export type CouponCode = "WELCOME10" | "TARA10";
export type CouponSelection = CouponCode | "WELCOME10,TARA10";

export function isCouponCode(code: string): code is CouponCode {
  return code === "WELCOME10" || code === "TARA10";
}

export function findSearchedCoupon(search: string): CouponCode | null {
  const code = search.trim().toUpperCase();
  return isCouponCode(code) ? code : null;
}

export function parseCouponSelection(value: unknown): CouponCode[] | null {
  if (typeof value !== "string" || !value) return null;
  const codes = value.split(",");
  if (!codes.every(isCouponCode) || new Set(codes).size !== codes.length) return null;
  return codes;
}

export function formatCouponSelection(codes: readonly CouponCode[]): CouponSelection | undefined {
  if (codes.includes("WELCOME10") && codes.includes("TARA10")) return "WELCOME10,TARA10";
  return codes[0];
}

export type CouponItem = {
  price: number;
  quantity: number;
};

export function getCouponDiscount(
  codes: readonly CouponCode[],
  items: CouponItem[],
  isFirstOrder: boolean,
): number {
  const eligibleCodes = new Set(
    codes.filter((code) => isCouponCode(code) && (code !== "WELCOME10" || isFirstOrder)),
  );
  if (eligibleCodes.size === 0) return 0;

  const validItems = items.filter(
    (item) =>
      Number.isFinite(item.price) &&
      item.price >= 0 &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0,
  );
  const subtotal = validItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return Math.round(subtotal * 0.1 * eligibleCodes.size);
}
