"use client";

import Image from "@/components/ui/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  ArrowRight,
  ShieldCheck,
  Truck,
  TicketCheck,
} from "lucide-react";
import { CheckoutJourney } from "@/components/checkout/checkout-journey";
import styles from "@/components/checkout/commerce.module.css";
import { useCart } from "@/store/cart-store";
import { useAuth } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { formatINR, getProductDisplayName } from "@/lib/utils";
import { getShopDisplayImage } from "@/lib/product-images";
import { trackWishlist } from "@/lib/analytics";
import {
  productHref,
  selectedProductVariant,
  unavailableProductSelection,
} from "@/lib/product-presentation";

export function CartView() {
  const router = useRouter();
  const items = useCart((s) => s.items);
  const setQuantity = useCart((s) => s.setQuantity);
  const remove = useCart((s) => s.remove);
  const { user, openAuthModal } = useAuth();
  const unavailable = items.some((item) =>
    unavailableProductSelection(item.product, item.selectedColorSlug, item.variantId),
  );
  const subtotal = items.reduce(
    (acc, i) =>
      acc +
      (selectedProductVariant(i.product, i.selectedColorSlug, i.variantId)?.price ??
        i.product.price) *
        i.quantity,
    0,
  );
  const shipping = 0;
  const total = subtotal + shipping;
  const unitCount = items.reduce((count, item) => count + item.quantity, 0);

  if (items.length === 0) {
    return (
      <section className="container py-16 md:py-24">
        <div className="mx-auto flex max-w-md flex-col items-center text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-muted">
            <ShoppingBag className="h-7 w-7 text-muted-foreground" />
          </span>
          <h1 className="mt-4 font-display text-3xl">Your cart is empty</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Discover totes, slings, and backpacks built for the everyday.
          </p>
          <Button asChild size="lg" className="mt-6">
            <Link href="/shop">Shop Bags</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <CheckoutJourney step={0} />
      <div className={styles.content}>
        <div className={styles.intro}>
          <div>
            <p className={styles.eyebrow}>Your next everyday favourite</p>
            <h1 className={styles.title}>
              Your shopping bag <span className="text-xl text-stone-400">({unitCount})</span>
            </h1>
            <p className={styles.description}>A few good choices. All in one place.</p>
          </div>
          <Link
            href="/wishlist"
            className="hidden text-xs text-primary underline underline-offset-4 sm:block"
          >
            Your wishlist
          </Link>
        </div>
        {unavailable && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            A selected colour is no longer available. Remove it and choose another colour before
            checkout.
          </p>
        )}

        <div className={styles.grid}>
          <div>
            <div className={`${styles.savings} flex items-center gap-2`}>
              <Truck size={16} /> Complimentary shipping on your order
            </div>
            <ul className={`${styles.panel} divide-y divide-border`}>
              {items.map(({ product, quantity, selectedColorSlug, variantId }) => {
                const variant = selectedProductVariant(product, selectedColorSlug, variantId);
                if (unavailableProductSelection(product, selectedColorSlug, variantId)) {
                  return (
                    <li key={variantId} className="flex items-center justify-between gap-3 p-4">
                      <p className="text-sm">{product.name}: selected colour unavailable</p>
                      <button
                        onClick={() => remove(product.id, selectedColorSlug)}
                        className="text-sm text-red-700"
                      >
                        Remove
                      </button>
                    </li>
                  );
                }
                const price = variant?.price ?? product.price;
                const compareAtPrice =
                  variant?.price === undefined ? product.compareAtPrice : variant.compareAtPrice;

                // Display name and image
                const displayName = variant
                  ? getProductDisplayName(product, variant)
                  : product.name;
                const displayImage = variant
                  ? getShopDisplayImage(product, variant)
                  : product.image;

                return (
                  <li
                    key={variantId} // Use variantId as key - this uniquely identifies each variant (same pattern as wishlist)
                    className={styles.bagItem}
                  >
                    <Link
                      href={productHref(product, variant ?? undefined)}
                      className={styles.productImage}
                    >
                      <Image
                        src={displayImage}
                        alt={displayName}
                        fill
                        sizes="96px"
                        className="object-cover"
                      />
                    </Link>

                    <div className="flex flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={productHref(product, variant ?? undefined)}
                            className={`${styles.itemName} line-clamp-2 hover:underline`}
                          >
                            {displayName}
                          </Link>
                        </div>
                        <button
                          aria-label={`Remove ${displayName}`}
                          onClick={() => {
                            remove(product.id, selectedColorSlug);
                            // Track remove from cart event
                            trackWishlist(product, "remove", user?.id);
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-stone-50 hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <p className={styles.itemMeta}>{product.category.replace("-", " ")}</p>

                      <div className="mt-auto flex items-center justify-between pt-2">
                        <div className={styles.quantity}>
                          <button
                            aria-label="Decrease quantity"
                            className="inline-flex h-8 w-8 items-center justify-center hover:bg-muted"
                            onClick={() =>
                              setQuantity(product.id, Math.max(0, quantity - 1), selectedColorSlug)
                            }
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-8 text-center text-sm">{quantity}</span>
                          <button
                            aria-label="Increase quantity"
                            className="inline-flex h-8 w-8 items-center justify-center hover:bg-muted"
                            onClick={() => setQuantity(product.id, quantity + 1, selectedColorSlug)}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="text-right">
                          <p className="text-sm font-semibold">{formatINR(price * quantity)}</p>
                          {compareAtPrice && (
                            <p className="text-xs text-muted-foreground line-through">
                              {formatINR(compareAtPrice * quantity)}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className={styles.trust}>
              <span>
                <ShieldCheck size={15} /> Secure payments
              </span>
              <span>
                <Truck size={15} /> Free shipping
              </span>
              <span>
                <ShoppingBag size={15} /> Made for your everyday
              </span>
            </div>
          </div>
          <aside className={styles.summary}>
            <h2 className={styles.summaryTitle}>
              Price details <span className="font-normal text-stone-400">({unitCount} items)</span>
            </h2>
            <div className={styles.couponTrigger}>
              <TicketCheck size={20} className="shrink-0 text-primary" />
              <div>
                <strong>Good things come with offers</strong>
                <small>Explore the WELCOME10 first-order offer at checkout.</small>
              </div>
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Bag total</dt>
                <dd>{formatINR(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Shipping</dt>
                <dd className="text-emerald-700">
                  {shipping === 0 ? "FREE" : formatINR(shipping)}
                </dd>
              </div>
              <Separator className="my-3" />
              <div className="flex justify-between text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatINR(total)}</dd>
              </div>
            </dl>

            <p className="mt-2 text-[10px] text-stone-500">
              Payment charges and eligible offers are shown at checkout.
            </p>
            <div className={styles.actionArea}>
              <div className={styles.mobileTotal}>
                <span>Bag total</span>
                <strong>{formatINR(total)}</strong>
              </div>
              <Button
                size="lg"
                disabled={unavailable}
                className={`${styles.action} w-full`}
                onClick={() => {
                  if (!user) {
                    openAuthModal("Please log in to proceed to checkout.");
                  } else {
                    router.push("/checkout");
                  }
                }}
              >
                Proceed to checkout
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
            <Button asChild size="sm" variant="ghost" className="mt-2 w-full">
              <Link href="/shop">Continue shopping</Link>
            </Button>
          </aside>
        </div>
      </div>
    </section>
  );
}
