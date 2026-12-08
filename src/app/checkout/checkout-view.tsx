"use client";

import { useState, useEffect, useRef } from "react";
import Image from "@/components/ui/image";
import Link from "next/link";
import {
  ShoppingBag,
  MapPin,
  CreditCard,
  Check,
  ChevronRight,
  Banknote,
  Smartphone,
  Loader2,
  TicketCheck,
  ShieldCheck,
  Truck,
  Pencil,
} from "lucide-react";
import { CheckoutJourney } from "@/components/checkout/checkout-journey";
import styles from "@/components/checkout/commerce.module.css";
import { useCart, generateVariantId } from "@/store/cart-store";
import { useAuth } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { formatINR, getProductDisplayName } from "@/lib/utils";
import { getShopDisplayImage } from "@/lib/product-images";
import { UPIPayment } from "@/components/payment/upi-payment";
import { CardPayment } from "@/components/payment/card-payment";
import { trackCheckout, trackPurchase } from "@/lib/analytics";
import {
  findSearchedCoupon,
  formatCouponSelection,
  getCouponDiscount,
  type CouponCode,
} from "@/lib/coupons";
import {
  orderItemFromCart,
  selectedProductVariant,
  unavailableProductSelection,
} from "@/lib/product-presentation";

// ── Types ─────────────────────────────────────────────────────────────────────
type Address = {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
};

type PaymentMethod = "cod" | "upi" | "card";
type FirstOrderCheck = { userId: string; eligible: boolean } | { userId: string; error: true };

const SAVED_ADDRESS_KEY = "kibana-saved-address";
type Step = 0 | 1 | 2;

const INDIA_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

function emptyAddress(): Address {
  return {
    fullName: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    pincode: "",
  };
}

function loadSavedAddress(): Address {
  if (typeof window === "undefined") return emptyAddress();
  try {
    return JSON.parse(localStorage.getItem(SAVED_ADDRESS_KEY) ?? "null") ?? emptyAddress();
  } catch {
    return emptyAddress();
  }
}

function saveAddress(addr: Address) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SAVED_ADDRESS_KEY, JSON.stringify(addr));
  } catch {}
}

// ── Component ─────────────────────────────────────────────────────────────────
export function CheckoutView() {
  const items = useCart((s) => s.items);
  const isLoading = useCart((s) => s.isLoading);
  const clearCart = useCart((s) => s.clear);
  const { user, openAuthModal } = useAuth();

  const [step, setStep] = useState<Step>(0);
  const [address, setAddress] = useState<Address>(emptyAddress());
  const [payment, setPayment] = useState<PaymentMethod | null>(null);
  const upiId = "";
  const [placing, setPlacing] = useState(false);
  const [errors, setErrors] = useState<Partial<Address>>({});
  const [orderId, setOrderId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const placingRef = useRef(false);
  const [firstOrderCheck, setFirstOrderCheck] = useState<FirstOrderCheck | null>(null);
  const [firstOrderCheckAttempt, setFirstOrderCheckAttempt] = useState(0);
  const [selectedCoupons, setSelectedCoupons] = useState<CouponCode[]>([]);
  const [couponSearch, setCouponSearch] = useState("");
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [step]);

  // Load saved address on mount
  useEffect(() => {
    setMounted(true);
    const saved = loadSavedAddress();
    if (saved.fullName) setAddress(saved);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;

    fetch("/api/admin/check-first-order")
      .then(async (response) => {
        const data = (await response.json()) as { isFirstTime?: unknown; error?: string };
        if (!response.ok || typeof data.isFirstTime !== "boolean") {
          throw new Error(data.error || "Could not check first-order eligibility");
        }
        if (active) {
          setFirstOrderCheck({ userId: user.id, eligible: data.isFirstTime });
        }
      })
      .catch((error) => {
        console.error("Failed to check first-order eligibility:", error);
        if (active) setFirstOrderCheck({ userId: user.id, error: true });
      });

    return () => {
      active = false;
    };
  }, [user?.id, firstOrderCheckAttempt]);

  const currentFirstOrderCheck =
    user && firstOrderCheck?.userId === user.id ? firstOrderCheck : null;
  const firstOrderEligible =
    currentFirstOrderCheck !== null &&
    "eligible" in currentFirstOrderCheck &&
    currentFirstOrderCheck.eligible;
  const firstOrderCheckFailed =
    currentFirstOrderCheck !== null && "error" in currentFirstOrderCheck;
  const unitCount = items.reduce((count, item) => count + item.quantity, 0);
  const couponDiscount = getCouponDiscount(
    selectedCoupons,
    items.map((item) => ({
      price: orderItemFromCart(item).price,
      quantity: item.quantity,
    })),
    firstOrderEligible,
  );
  const couponCode = formatCouponSelection(selectedCoupons);
  const couponLabel = couponCode?.replace(",", ", ");

  useEffect(() => {
    if (selectedCoupons.includes("WELCOME10") && currentFirstOrderCheck && !firstOrderEligible) {
      setSelectedCoupons((current) => current.filter((code) => code !== "WELCOME10"));
    }
  }, [selectedCoupons, currentFirstOrderCheck, firstOrderEligible]);

  function toggleCoupon(code: CouponCode) {
    setSelectedCoupons((current) =>
      current.includes(code) ? current.filter((selected) => selected !== code) : [...current, code],
    );
  }

  // ⚡ Pricing Configuration
  const COD_CHARGES = 100; // COD charges added after discount
  const ONLINE_DISCOUNT = 100; // Online discount deducted after discount
  const unavailable = items.some((item) =>
    unavailableProductSelection(item.product, item.selectedColorSlug, item.variantId),
  );

  // Track checkout initiation when user reaches payment step
  useEffect(() => {
    if (step === 2 && items.length > 0 && !unavailable) {
      const subtotal = items.reduce((acc, i) => {
        return acc + orderItemFromCart(i).price * i.quantity;
      }, 0);
      const shipping = 0;
      const subtotalWithShipping = subtotal + shipping;
      // Calculate charges based on payment method
      const codCharges = payment === "cod" ? COD_CHARGES : 0;
      const upiDiscount = payment === "upi" ? -ONLINE_DISCOUNT : 0;
      const cardDiscount = payment === "card" ? -ONLINE_DISCOUNT : 0;
      const total = subtotalWithShipping + codCharges + upiDiscount + cardDiscount - couponDiscount;
      trackCheckout(items, total, user?.id);
    }
  }, [step, items, payment, user?.id, unavailable, couponDiscount]);

  if (unavailable) {
    return (
      <section className="container py-16">
        <p role="alert">
          A selected colour is no longer available. Remove it from your cart and choose another
          colour before checkout.
        </p>
        <Link href="/cart" className="mt-4 inline-block underline">
          Return to cart
        </Link>
      </section>
    );
  }

  const subtotal = items.reduce((acc, i) => {
    return acc + orderItemFromCart(i).price * i.quantity;
  }, 0);
  const hasItems = items.length > 0;
  const shipping = 0;
  const subtotalWithShipping = subtotal + shipping;
  // Calculate charges based on payment method
  const codCharges = step === 2 && payment === "cod" ? COD_CHARGES : 0;
  const upiDiscount = step === 2 && payment === "upi" ? -ONLINE_DISCOUNT : 0;
  const cardDiscount = step === 2 && payment === "card" ? -ONLINE_DISCOUNT : 0;
  const total = subtotalWithShipping + codCharges + upiDiscount + cardDiscount - couponDiscount;

  // ── Wait for cart to load ────────────────────────────────────────────────
  if (!mounted || isLoading) {
    return (
      <section className={styles.page}>
        <div className={`${styles.confirmation} flex flex-col items-center text-center`}>
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-muted">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
          <h1 className="mt-5 font-display text-3xl">Loading checkout...</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Please wait while we prepare your order.
          </p>
        </div>
      </section>
    );
  }

  // ── Order confirmed screen ────────────────────────────────────────────────
  if (orderId) {
    return (
      <section className={`${styles.page} ${styles.confirmationPage}`}>
        <div className={styles.confirmation}>
          <span className={styles.confirmationCheck}>
            <Check aria-hidden="true" />
          </span>
          <p className={styles.confirmationEyebrow}>A little joy is on its way</p>
          <h1 className={styles.title}>It's in the bag.</h1>
          <p className={styles.confirmationMessage}>
            Thank you, <strong>{address.fullName}</strong>. Your order is confirmed.
          </p>
          <p className={styles.confirmationReference}>Order #{orderId.slice(-8).toUpperCase()}</p>
          <div className={styles.confirmationDetails}>
            <div className={styles.confirmationDetail}>
              <p className={styles.confirmationLabel}>
                <MapPin size={14} aria-hidden="true" /> Delivery to
              </p>
              <p className="font-medium">{address.fullName}</p>
              <p className="text-muted-foreground">
                {address.addressLine1}
                {address.addressLine2 ? `, ${address.addressLine2}` : ""}
              </p>
              <p className="text-muted-foreground">
                {address.city}, {address.state} – {address.pincode}
              </p>
              <p className="text-muted-foreground">{address.phone}</p>
            </div>
            <div className={styles.confirmationDetail}>
              <p className={styles.confirmationLabel}>
                <CreditCard size={14} aria-hidden="true" /> Payment
              </p>
              <p className="font-medium capitalize">
                {payment === "cod"
                  ? "Cash on Delivery"
                  : payment === "upi"
                    ? "UPI"
                    : "Debit / Credit Card"}
              </p>
            </div>
          </div>
          <div className={styles.confirmationActions}>
            <Button asChild variant="outline">
              <Link href="/orders">View My Orders</Link>
            </Button>
            <Button asChild>
              <Link href="/shop">Continue Shopping</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

  if (!hasItems) {
    return (
      <section className="container py-16 md:py-24">
        <div className="mx-auto flex max-w-md flex-col items-center text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-muted">
            <ShoppingBag className="h-8 w-8 text-muted-foreground" />
          </span>
          <h1 className="mt-5 font-display text-3xl">Your cart is empty</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Add at least one product to continue checkout.
          </p>
          <Button asChild className="mt-6">
            <Link href="/shop">Browse Products</Link>
          </Button>
        </div>
      </section>
    );
  }

  // ── Validation ─────────────────────────────────────────────────────────────
  function validateAddress(): boolean {
    const e: Partial<Address> = {};
    if (!address.fullName.trim()) e.fullName = "Full name is required.";
    if (!/^\d{10}$/.test(address.phone)) e.phone = "Enter a valid 10-digit phone number.";
    if (!address.addressLine1.trim()) e.addressLine1 = "Address is required.";
    if (!address.city.trim()) e.city = "City is required.";
    if (!address.state) e.state = "Select a state.";
    if (!/^\d{6}$/.test(address.pincode)) e.pincode = "Enter a valid 6-digit pincode.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleContinueToPayment() {
    if (!user) {
      openAuthModal("Please log in to proceed to checkout.");
      return;
    }
    if (!currentFirstOrderCheck || firstOrderCheckFailed) return;
    if (!validateAddress()) return;
    saveAddress(address);
    setStep(2);
  }

  // ── Place order ────────────────────────────────────────────────────────────
  async function placeOrder() {
    if (placingRef.current) return;
    if (payment !== "cod") {
      setCheckoutError("Choose a payment method and use its payment button to continue.");
      return;
    }
    if (!user) {
      openAuthModal("Please log in to place your order.");
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    setCheckoutError(null);
    const id = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const paymentLabel = "Cash on Delivery";
    const shippingText = `${address.fullName}, ${address.addressLine1}${address.addressLine2 ? ", " + address.addressLine2 : ""}, ${address.city}, ${address.state} - ${address.pincode}, Phone: ${address.phone}`;
    const body = {
      id,
      user: { name: user.name, email: user.email, id: user.id },
      items: items.map(orderItemFromCart),
      total,
      couponCode,
      couponDiscount,
      status: "pending",
      shippingAddress: shippingText,
      paymentMethod: paymentLabel,
      paymentStatus: "pending",
      placedAt: new Date().toISOString(),
    };
    try {
      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const contentType = res.headers.get("content-type");
        const data = contentType?.includes("application/json")
          ? ((await res.json()) as { error?: string })
          : null;
        throw new Error(data?.error || "We couldn't place your order. Please try again.");
      }

      // Build item details for analytics tracking with complete variant information
      const itemDetails = items.map((i) => {
        const variant = selectedProductVariant(i.product, i.selectedColorSlug, i.variantId);

        const variantId = i.variantId || generateVariantId(i.product.id, i.selectedColorSlug);
        const displayName = getProductDisplayName(i.product, variant);
        const displayImage = variant
          ? getShopDisplayImage(i.product, variant)
          : i.product.displayImage || i.product.image;

        return {
          variantId,
          productName: displayName,
          productImage: displayImage,
        };
      });

      // Track Purchase event for Meta Pixel & Conversions API with complete variant details
      trackPurchase(id, items, total, user.id, paymentLabel, user.email, itemDetails);

      // Send order confirmation email (async, don't wait for it)
      fetch("/api/orders/send-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          orderId: id,
          items: body.items,
          subtotal,
          shipping,
          codCharges,
          couponCode,
          couponDiscount,
          onlinePaymentDiscount: Math.abs(upiDiscount + cardDiscount),
          total,
          paymentMethod: paymentLabel,
          shippingAddress: shippingText,
          placedAt: new Date().toISOString(),
        }),
      }).catch((error) => console.error("Failed to send order email:", error));

      clearCart();
      setOrderId(id);
    } catch (error) {
      console.error("Failed to place order:", error);
      setCheckoutError(
        `${error instanceof Error ? error.message : "We couldn't place your order. Please try again."} Your bag has been kept.`,
      );
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }

  // ── Handle UPI payment success ──────────────────────────────────────────────
  async function handleUPISuccess(transactionId: string) {
    if (placingRef.current) return;
    if (!user) {
      openAuthModal("Please log in to complete your order.");
      return;
    }

    placingRef.current = true;
    setPlacing(true);
    setCheckoutError(null);
    try {
      const id = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const shippingText = `${address.fullName}, ${address.addressLine1}${address.addressLine2 ? ", " + address.addressLine2 : ""}, ${address.city}, ${address.state} - ${address.pincode}, Phone: ${address.phone}`;

      const body = {
        id,
        user: { name: user.name, email: user.email, id: user.id },
        items: items.map(orderItemFromCart),
        total,
        couponCode,
        couponDiscount,
        status: "confirmed",
        shippingAddress: shippingText,
        paymentMethod: `UPI (${upiId})`,
        paymentStatus: "paid",
        paymentId: transactionId,
        placedAt: new Date().toISOString(),
      };

      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error("Failed to save order");

      // Track Purchase event for Meta Pixel & Conversions API
      trackPurchase(id, items, total, user.id, `UPI (${upiId})`, user.email);

      // Send order confirmation email (async, don't wait for it)
      fetch("/api/orders/send-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          orderId: id,
          items: body.items,
          subtotal,
          shipping,
          codCharges,
          couponCode,
          couponDiscount,
          onlinePaymentDiscount: Math.abs(upiDiscount + cardDiscount),
          total,
          paymentMethod: `UPI (${upiId})`,
          shippingAddress: shippingText,
          placedAt: new Date().toISOString(),
        }),
      }).catch((error) => console.error("Failed to send order email:", error));

      clearCart();
      setOrderId(id);
    } catch (error) {
      console.error("Error saving order:", error);
      setCheckoutError(
        "Payment received but the order could not be saved. Please contact support with Transaction ID: " +
          transactionId,
      );
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }

  // ── Handle Card payment success ─────────────────────────────────────────────
  async function handleCardSuccess(paymentId: string) {
    if (placingRef.current) return;
    if (!user) {
      openAuthModal("Please log in to complete your order.");
      return;
    }

    placingRef.current = true;
    setPlacing(true);
    setCheckoutError(null);
    try {
      const id = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const shippingText = `${address.fullName}, ${address.addressLine1}${address.addressLine2 ? ", " + address.addressLine2 : ""}, ${address.city}, ${address.state} - ${address.pincode}, Phone: ${address.phone}`;

      const body = {
        id,
        user: { name: user.name, email: user.email, id: user.id },
        items: items.map(orderItemFromCart),
        total,
        couponCode,
        couponDiscount,
        status: "confirmed",
        shippingAddress: shippingText,
        paymentMethod: "Debit / Credit Card",
        paymentStatus: "paid",
        paymentId: paymentId,
        placedAt: new Date().toISOString(),
      };

      const res = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error("Failed to save order");

      // Track Purchase event for Meta Pixel & Conversions API
      trackPurchase(id, items, total, user.id, "Debit / Credit Card", user.email);

      // Send order confirmation email (async, don't wait for it)
      fetch("/api/orders/send-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user.email,
          name: user.name,
          orderId: id,
          items: body.items,
          subtotal,
          shipping,
          codCharges,
          couponCode,
          couponDiscount,
          onlinePaymentDiscount: Math.abs(upiDiscount + cardDiscount),
          total,
          paymentMethod: "Debit / Credit Card",
          shippingAddress: shippingText,
          placedAt: new Date().toISOString(),
        }),
      }).catch((error) => console.error("Failed to send order email:", error));

      clearCart();
      setOrderId(id);
    } catch (error) {
      console.error("Error saving order:", error);
      setCheckoutError(
        "Payment received but the order could not be saved. Please contact support with Payment ID: " +
          paymentId,
      );
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  }

  return (
    <section className={styles.page}>
      {placing && (
        <p role="status" className="border-b bg-muted px-5 py-3 text-center text-sm">
          Saving your order. Please do not close this page or pay again.
        </p>
      )}
      <CheckoutJourney step={step} onBack={placing ? undefined : setStep} />
      <div className={styles.content}>
        <div className={styles.intro}>
          <div>
            <p className={styles.eyebrow}>Thoughtfully chosen. Almost yours.</p>
            <h1 className={styles.title}>
              {step === 0
                ? "A final look at your bag."
                : step === 1
                  ? "Where should we send it?"
                  : "The finishing touch."}
            </h1>
            <p className={styles.description}>
              {step === 0
                ? `${unitCount} ${unitCount === 1 ? "item" : "items"} selected. Review your favourites before you continue.`
                : step === 1
                  ? "Add your delivery details. We'll take it from here."
                  : "Choose how you'd like to pay for your new favourites."}
            </p>
          </div>
          {step === 0 && (
            <Link
              href="/cart"
              className="flex shrink-0 items-center gap-1.5 text-xs text-primary underline underline-offset-4"
            >
              <Pencil size={13} /> Edit bag
            </Link>
          )}
        </div>
        {checkoutError && (
          <p
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {checkoutError}
          </p>
        )}
        <div className={styles.grid}>
          {/* Left panel */}
          <div>
            {/* Step 0 – Order Summary */}
            {step === 0 && (
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div className="rounded-lg bg-primary/10 p-2">
                    <ShoppingBag className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                      Your bag
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {unitCount} item{unitCount !== 1 ? "s" : ""} selected
                    </p>
                  </div>
                </div>
                <ul className="divide-y divide-border">
                  {items.map(({ product, quantity, selectedColorSlug, variantId }) => {
                    const variant = selectedProductVariant(product, selectedColorSlug, variantId);
                    const displayName = getProductDisplayName(product, variant);
                    const displayImage = variant
                      ? getShopDisplayImage(product, variant)
                      : product.displayImage || product.image;

                    return (
                      <li
                        key={variantId} // Use variantId as key - this uniquely identifies each variant (same pattern as wishlist and cart)
                        className={styles.bagItem}
                      >
                        <div className={styles.productImage}>
                          <Image
                            src={displayImage}
                            alt={displayName}
                            fill
                            sizes="(max-width: 767px) 86px, 112px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1 py-1">
                          <p className={styles.itemName}>{displayName}</p>
                          <p className={styles.itemMeta}>{product.category.replace("-", " ")}</p>
                          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                            <span className="rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-600">
                              Qty: {quantity}
                            </span>
                            <p className="text-sm font-bold text-slate-900">
                              {formatINR((variant?.price ?? product.price) * quantity)}
                            </p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className={styles.actionArea}>
                  <div className={styles.mobileTotal}>
                    <span>Total payable</span>
                    <strong>{formatINR(total)}</strong>
                  </div>
                  {user && !currentFirstOrderCheck && (
                    <p role="status" className="mb-3 text-sm text-muted-foreground">
                      Checking first-order offer...
                    </p>
                  )}
                  {user && firstOrderCheckFailed && (
                    <div className="mb-3 flex items-center justify-between gap-3 text-sm text-red-700">
                      <p role="alert">
                        We couldn’t verify first-order eligibility. Please try again to continue.
                      </p>
                      <button
                        type="button"
                        className="shrink-0 underline"
                        onClick={() => {
                          setFirstOrderCheck(null);
                          setFirstOrderCheckAttempt((attempt) => attempt + 1);
                        }}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  <Button
                    size="lg"
                    className={`${styles.action} w-full`}
                    onClick={() => {
                      if (!user) {
                        openAuthModal("Please log in to proceed to checkout.");
                        return;
                      }
                      if (currentFirstOrderCheck && !firstOrderCheckFailed) setStep(1);
                    }}
                    disabled={!!user && (!currentFirstOrderCheck || firstOrderCheckFailed)}
                  >
                    Add delivery address <ChevronRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 1 – Delivery Address */}
            {step === 1 && (
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div className="rounded-lg bg-blue-50 p-2">
                    <MapPin className="h-5 w-5 text-blue-600" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                      Delivery Address
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Where should we deliver your order?
                    </p>
                  </div>
                </div>
                <div className="space-y-5 px-5 py-6 sm:px-6">
                  <p className="rounded-lg bg-stone-50 px-4 py-3 text-xs text-stone-500">
                    If you've saved an address on this device, it's filled in below. Review your
                    details before continuing.
                  </p>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label="Full Name *" error={errors.fullName}>
                      <input
                        type="text"
                        className={inputCls(!!errors.fullName)}
                        placeholder="Ramesh Kumar"
                        value={address.fullName}
                        onChange={(e) => {
                          setAddress((a) => ({ ...a, fullName: e.target.value }));
                          setErrors((e2) => ({ ...e2, fullName: undefined }));
                        }}
                      />
                    </Field>
                    <Field label="Phone Number *" error={errors.phone}>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        className={inputCls(!!errors.phone)}
                        placeholder="9876543210"
                        value={address.phone}
                        onChange={(e) => {
                          setAddress((a) => ({
                            ...a,
                            phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                          }));
                          setErrors((e2) => ({ ...e2, phone: undefined }));
                        }}
                      />
                    </Field>
                  </div>
                  <Field label="Address Line 1 *" error={errors.addressLine1}>
                    <input
                      type="text"
                      className={inputCls(!!errors.addressLine1)}
                      placeholder="House/Flat No., Street, Area"
                      value={address.addressLine1}
                      onChange={(e) => {
                        setAddress((a) => ({ ...a, addressLine1: e.target.value }));
                        setErrors((e2) => ({ ...e2, addressLine1: undefined }));
                      }}
                    />
                  </Field>
                  <Field label="Address Line 2 (Landmark, Apartment, etc.)">
                    <input
                      type="text"
                      className={inputCls(false)}
                      placeholder="Optional - helps delivery"
                      value={address.addressLine2}
                      onChange={(e) => setAddress((a) => ({ ...a, addressLine2: e.target.value }))}
                    />
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-3">
                    <Field label="City *" error={errors.city}>
                      <input
                        type="text"
                        className={inputCls(!!errors.city)}
                        placeholder="Mumbai"
                        value={address.city}
                        onChange={(e) => {
                          setAddress((a) => ({ ...a, city: e.target.value }));
                          setErrors((e2) => ({ ...e2, city: undefined }));
                        }}
                      />
                    </Field>
                    <Field label="State *" error={errors.state}>
                      <select
                        className={
                          inputCls(!!errors.state) + " cursor-pointer appearance-none bg-white"
                        }
                        value={address.state}
                        onChange={(e) => {
                          setAddress((a) => ({ ...a, state: e.target.value }));
                          setErrors((e2) => ({ ...e2, state: undefined }));
                        }}
                      >
                        <option value="">Select state</option>
                        {INDIA_STATES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Pincode *" error={errors.pincode}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        className={inputCls(!!errors.pincode)}
                        placeholder="400001"
                        value={address.pincode}
                        onChange={(e) => {
                          setAddress((a) => ({
                            ...a,
                            pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                          }));
                          setErrors((e2) => ({ ...e2, pincode: undefined }));
                        }}
                      />
                    </Field>
                  </div>
                </div>
                <div className={styles.actionArea}>
                  <div className={styles.mobileTotal}>
                    <span>Total payable</span>
                    <strong>{formatINR(total)}</strong>
                  </div>
                  <Button
                    size="lg"
                    className={`${styles.action} w-full`}
                    onClick={handleContinueToPayment}
                  >
                    Continue to Payment <ChevronRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 2 – Payment */}
            {step === 2 && (
              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div className="rounded-lg bg-purple-50 p-2">
                    <CreditCard className="h-5 w-5 text-purple-600" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                      Payment Method
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Choose your preferred payment method
                    </p>
                  </div>
                </div>
                <div className={styles.paymentBody}>
                  <div className={styles.addressPreview}>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <p className="flex items-center gap-2 font-semibold">
                        <MapPin size={14} /> Deliver to {address.fullName}
                      </p>
                      <button
                        type="button"
                        className="text-xs text-primary underline"
                        onClick={() => setStep(1)}
                        disabled={placing}
                      >
                        Change
                      </button>
                    </div>
                    <p className="text-stone-500">
                      {address.addressLine1}, {address.city}, {address.state} - {address.pincode}
                    </p>
                  </div>
                  {/* COD */}
                  <div>
                    <PaymentOption
                      id="cod"
                      selected={payment === "cod"}
                      onSelect={() => setPayment("cod")}
                      icon={<Banknote className="h-6 w-6 text-accent" />}
                      title="Cash on Delivery"
                      subtitle="Pay when your order arrives at your doorstep"
                      disabled={placing}
                    />
                    {payment === "cod" && (
                      <p role="status" className={styles.codNotice}>
                        <Banknote size={16} aria-hidden="true" />
                        <span>
                          <strong>Extra {formatINR(COD_CHARGES)} for COD</strong>A cash-handling
                          charge is added to your total.
                        </span>
                      </p>
                    )}
                  </div>

                  {/* UPI */}
                  <div>
                    <PaymentOption
                      id="upi"
                      selected={payment === "upi"}
                      onSelect={() => setPayment("upi")}
                      icon={<Smartphone className="h-6 w-6 text-primary" />}
                      title="UPI Payment"
                      subtitle="Pay instantly using GPay, PhonePe, Paytm, BHIM"
                      badge={`Save ${formatINR(ONLINE_DISCOUNT)}`}
                      disabled={placing}
                    />
                    {payment === "upi" && (
                      <>
                        <p role="status" className={styles.prepaidNotice}>
                          <TicketCheck size={16} aria-hidden="true" />
                          <span>
                            <strong>{formatINR(ONLINE_DISCOUNT)} off all prepaid payments</strong>
                            Your prepaid discount is applied to the total.
                          </span>
                        </p>
                        <div className={`${styles.onlinePayment} mt-4 space-y-3 sm:ml-14`}>
                          <UPIPayment
                            amount={total}
                            upiId=""
                            email={user?.email || ""}
                            phone={address.phone || user?.phone || ""}
                            onSuccess={handleUPISuccess}
                            onError={(error) =>
                              setCheckoutError(`UPI payment couldn't be completed: ${error}`)
                            }
                            disabled={!user || placing}
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {/* Card */}
                  <div>
                    <PaymentOption
                      id="card"
                      selected={payment === "card"}
                      onSelect={() => setPayment("card")}
                      icon={<CreditCard className="h-6 w-6 text-purple-600" />}
                      title="Debit / Credit Card"
                      subtitle="Visa, Mastercard, RuPay - Secure & PCI Compliant"
                      badge={`Save ${formatINR(ONLINE_DISCOUNT)}`}
                      disabled={placing}
                    />
                    {payment === "card" && (
                      <>
                        <p role="status" className={styles.prepaidNotice}>
                          <TicketCheck size={16} aria-hidden="true" />
                          <span>
                            <strong>{formatINR(ONLINE_DISCOUNT)} off all prepaid payments</strong>
                            Your prepaid discount is applied to the total.
                          </span>
                        </p>
                        <div className={`${styles.onlinePayment} mt-4 space-y-3 sm:ml-14`}>
                          <CardPayment
                            amount={total}
                            email={user?.email || ""}
                            name={address.fullName || user?.name || ""}
                            phone={address.phone || user?.phone || ""}
                            onSuccess={handleCardSuccess}
                            onError={(error) =>
                              setCheckoutError(`Card payment couldn't be completed: ${error}`)
                            }
                            disabled={!user || placing}
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>
                {payment === "cod" && (
                  <div className={styles.actionArea}>
                    <div className={styles.mobileTotal}>
                      <span>Total payable</span>
                      <strong>{formatINR(total)}</strong>
                    </div>
                    <Button
                      size="lg"
                      className={`${styles.action} w-full`}
                      onClick={placeOrder}
                      disabled={placing}
                    >
                      {placing ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Placing Order...
                        </>
                      ) : (
                        <>
                          <Check className="mr-2 h-4 w-4" />
                          Place Order · {formatINR(total)}
                        </>
                      )}
                    </Button>
                  </div>
                )}
                {payment && payment !== "cod" && (
                  <div className="border-t border-slate-200 bg-blue-50/50 px-6 py-4 text-center">
                    <p className="text-xs text-slate-600">
                      ✓ Click the payment button above to complete your purchase securely
                    </p>
                  </div>
                )}
                {!payment && (
                  <p className={styles.paymentHint}>
                    Select a payment method to see your final total and continue.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Right panel – Order summary */}
          <aside className={styles.summary}>
            <div className={`${styles.summaryTitle} flex items-center gap-2`}>
              <div className="rounded-lg bg-primary/10 p-1.5">
                <ShoppingBag className="h-4 w-4 text-primary" />
              </div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Price details
              </h2>
            </div>

            <details className={styles.couponAccordion}>
              <summary
                className={styles.couponTrigger}
                onClick={(event) => {
                  if (placing) event.preventDefault();
                }}
                aria-disabled={placing}
              >
                <TicketCheck size={20} className="shrink-0 text-primary" />
                <span className="flex-1">
                  <strong>{couponLabel ? `${couponLabel} applied` : "Apply a coupon"}</strong>
                  <small>
                    {couponLabel
                      ? `You're saving ${formatINR(couponDiscount)}`
                      : "Explore offers or enter a code"}
                  </small>
                </span>
                <ChevronRight size={16} />
              </summary>
              <fieldset disabled={placing} className={styles.couponOptions}>
                <legend className="sr-only">Available coupons</legend>
                <label htmlFor="coupon-search" className={styles.couponSearchLabel}>
                  Search for a coupon
                </label>
                <input
                  id="coupon-search"
                  type="search"
                  value={couponSearch}
                  onChange={(event) => setCouponSearch(event.target.value)}
                  placeholder="Enter coupon code"
                  autoComplete="off"
                  className={styles.couponSearch}
                />
                <section aria-label="Available coupons" className="space-y-3">
                  {firstOrderEligible ? (
                    <button
                      type="button"
                      aria-pressed={selectedCoupons.includes("WELCOME10")}
                      onClick={() => toggleCoupon("WELCOME10")}
                      className={styles.couponCard}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span>
                          <span className="block text-sm font-bold text-slate-900">
                            A welcome gift: 10% off
                          </span>
                          <span className="mt-1 block text-xs text-slate-600">
                            Your first-order offer, just for you.
                          </span>
                          <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-slate-700">
                            WELCOME10
                          </span>
                        </span>
                        <TicketCheck
                          className={`mt-0.5 h-5 w-5 shrink-0 ${
                            selectedCoupons.includes("WELCOME10")
                              ? "text-emerald-600"
                              : "text-slate-400"
                          }`}
                        />
                      </span>
                    </button>
                  ) : user && currentFirstOrderCheck && !firstOrderCheckFailed ? (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      The first-order welcome offer isn’t available for this account.
                    </p>
                  ) : user && firstOrderCheckFailed ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Sign-in offers are unavailable until we can verify your order history.
                    </p>
                  ) : user ? (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      Checking your first-order offer…
                    </p>
                  ) : (
                    <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      Log in to see whether you qualify for our first-order welcome offer.
                    </p>
                  )}
                  {findSearchedCoupon(couponSearch) === "TARA10" && (
                    <button
                      type="button"
                      aria-pressed={selectedCoupons.includes("TARA10")}
                      onClick={() => toggleCoupon("TARA10")}
                      className={styles.couponCard}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span>
                          <span className="block text-sm font-bold text-slate-900">10% off</span>
                          <span className="mt-1 block text-xs text-slate-600">
                            Save 10% on your product subtotal.
                          </span>
                          <span className="mt-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tracking-wide text-slate-700">
                            TARA10
                          </span>
                        </span>
                        <TicketCheck
                          className={`mt-0.5 h-5 w-5 shrink-0 ${
                            selectedCoupons.includes("TARA10")
                              ? "text-emerald-600"
                              : "text-slate-400"
                          }`}
                        />
                      </span>
                    </button>
                  )}
                  {couponSearch.trim() && !findSearchedCoupon(couponSearch) && (
                    <p role="status" className="text-xs text-slate-600">
                      No matching coupon found.
                    </p>
                  )}
                </section>
                {selectedCoupons.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {selectedCoupons.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => toggleCoupon(code)}
                        className={`${styles.couponHint} underline`}
                      >
                        Remove {code}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className={styles.couponHint}>Select an offer to apply it.</p>
                )}
              </fieldset>
            </details>

            {couponDiscount > 0 && (
              <p role="status" className={styles.savings}>
                <TicketCheck size={14} className="mr-1 inline" /> Lovely choice. You saved{" "}
                {formatINR(couponDiscount)} with {couponLabel}.
              </p>
            )}

            {step >= 1 && (
              <>
                <ul className="mb-4 space-y-3 border-b border-slate-200 pb-4">
                  {items.map(({ product, quantity, selectedColorSlug, variantId }) => {
                    const variant = selectedProductVariant(product, selectedColorSlug, variantId);
                    const displayName = getProductDisplayName(product, variant);
                    const displayImage = variant
                      ? getShopDisplayImage(product, variant)
                      : product.displayImage || product.image;
                    const variantColorName =
                      variant?.color ||
                      (selectedColorSlug ? selectedColorSlug.replace("-", " ") : "");

                    return (
                      <li
                        key={variantId} // Use variantId as key - this uniquely identifies each variant (same pattern as wishlist and cart)
                        className="flex items-start gap-3 text-xs"
                      >
                        <div className="relative h-12 w-10 flex-shrink-0 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                          <Image
                            src={displayImage}
                            alt={displayName}
                            fill
                            sizes="40px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-slate-900">{displayName}</p>
                          {variantColorName && (
                            <p className="mt-0.5 truncate text-slate-600">
                              <span className="font-semibold capitalize">{variantColorName}</span>
                            </p>
                          )}
                          <p className="mt-1 text-slate-500">Qty: {quantity}</p>
                        </div>
                        <p className="shrink-0 text-right font-bold text-slate-900">
                          {formatINR((variant?.price ?? product.price) * quantity)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            <dl className={`${styles.priceDetails} mb-4 space-y-3`}>
              <div className="flex items-center justify-between text-sm">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="font-medium text-foreground">{formatINR(subtotal)}</dd>
              </div>
              <div className="flex items-center justify-between text-sm">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd className="font-medium text-foreground">
                  {shipping === 0 ? "FREE" : formatINR(shipping)}
                </dd>
              </div>
              {codCharges > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <dt className="text-muted-foreground">COD charges</dt>
                  <dd className="font-medium text-foreground">{formatINR(codCharges)}</dd>
                </div>
              )}
              {couponDiscount > 0 && couponLabel && (
                <div className="flex items-center justify-between text-sm">
                  <dt className="text-muted-foreground">Coupon ({couponLabel})</dt>
                  <dd className="font-medium text-emerald-600">{formatINR(-couponDiscount)}</dd>
                </div>
              )}
              {upiDiscount + cardDiscount < 0 && (
                <div className="flex items-center justify-between text-sm">
                  <dt className="text-muted-foreground">Prepaid discount</dt>
                  <dd className="font-medium text-emerald-600">
                    {formatINR(upiDiscount + cardDiscount)}
                  </dd>
                </div>
              )}
            </dl>

            <div className="mb-4 border-t border-border pt-4">
              <div className="flex items-center justify-between text-lg">
                <span className="text-sm font-semibold text-foreground">Total payable</span>
                <strong className="text-xl font-bold text-foreground">{formatINR(total)}</strong>
              </div>
              <p className="mt-1 text-[10px] text-stone-400">
                {step === 2 && payment
                  ? "Including all applicable charges"
                  : "Payment adjustments appear after you choose a payment method."}
              </p>
            </div>

            {step >= 1 && address.fullName && (
              <div className="rounded-lg border border-border bg-muted p-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-foreground">
                  📍 Delivering To
                </p>
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-foreground">{address.fullName}</p>
                  {address.addressLine1 && (
                    <p className="text-muted-foreground">
                      {address.addressLine1}
                      {address.addressLine2 ? `, ${address.addressLine2}` : ""}
                    </p>
                  )}
                  {address.city && (
                    <p className="text-muted-foreground">
                      {address.city}
                      {address.state ? `, ${address.state}` : ""}
                      {address.pincode ? ` – ${address.pincode}` : ""}
                    </p>
                  )}
                  {address.phone && (
                    <p className="mt-1.5 font-medium text-muted-foreground">📞 {address.phone}</p>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
        <div className={styles.trust}>
          <span>
            <ShieldCheck size={15} /> Secure payments
          </span>
          <span>
            <Truck size={15} /> Complimentary shipping
          </span>
          <span>
            <ShoppingBag size={15} /> Thoughtfully made for you
          </span>
        </div>
      </div>
    </section>
  );
}

// ── Helper sub-components ──────────────────────────────────────────────────────
function inputCls(hasError: boolean) {
  return `w-full border ${hasError ? "border-red-400 bg-red-50" : "border-border bg-card"} px-4 py-2.5 text-sm rounded-lg outline-none focus:ring-2 ${hasError ? "focus:ring-red-200" : "focus:ring-muted"} focus:border-border transition-all placeholder:text-muted-foreground`;
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block">
        <span className="mb-2 block text-xs font-semibold tracking-wide text-foreground">
          {label}
        </span>
        {children}
      </label>
      {error && (
        <p role="alert" className="mt-1.5 text-xs font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

function PaymentOption({
  id: _id,
  selected,
  onSelect,
  icon,
  title,
  subtitle,
  badge,
  disabled,
}: {
  id: string;
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={styles.paymentOption}
    >
      <div
        className={`${styles.paymentRadio} ${
          selected
            ? "border-primary bg-primary"
            : "bg-card border-border group-hover:border-primary"
        }`}
      >
        {selected && <div className="bg-card h-2 w-2 rounded-full" />}
      </div>
      <div className={styles.paymentContent}>
        <p className={styles.paymentTitle}>{title}</p>
        <p className={styles.paymentSubtitle}>{subtitle}</p>
        {badge && <span className={styles.paymentBadge}>{badge}</span>}
      </div>
      <div className={styles.paymentIcon} aria-hidden="true">
        {icon}
      </div>
    </button>
  );
}
