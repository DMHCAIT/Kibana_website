"use client";

import Link from "next/link";
import { Check, LockKeyhole, ShoppingBag, MapPin, CreditCard } from "lucide-react";
import styles from "./commerce.module.css";

const steps = [
  { label: "Bag", icon: ShoppingBag },
  { label: "Address", icon: MapPin },
  { label: "Payment", icon: CreditCard },
];

export function CheckoutJourney({
  step,
  onBack,
}: {
  step: 0 | 1 | 2;
  onBack?: (step: 0 | 1) => void;
}) {
  return (
    <div className={styles.journey}>
      <Link href="/shop" className={styles.continueShopping}>
        Continue shopping
      </Link>
      <nav aria-label="Checkout progress">
        <ol className={styles.steps}>
          {steps.map(({ label, icon: Icon }, index) => (
            <li
              key={label}
              aria-current={index === step ? "step" : undefined}
              data-complete={index < step}
            >
              {index < step && onBack ? (
                <button type="button" onClick={() => onBack(index === 0 ? 0 : 1)}>
                  <span>
                    <Check size={15} />
                  </span>
                  {label}
                </button>
              ) : (
                <span className={styles.stepLabel}>
                  <span>
                    <Icon size={15} />
                  </span>
                  {label}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <span className={styles.secure}>
        <LockKeyhole size={14} /> Secure checkout
      </span>
    </div>
  );
}
