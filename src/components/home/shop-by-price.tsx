import type { Product } from "@/types/product";
import { ProductCard } from "@/components/product/product-card";
import { SectionHeading } from "./section-heading";

export function ShopByPrice({ products }: { products: Product[] }) {
  // Pick the 3 trending mid-tier items, displayed with Add to Cart (full variant)
  const items = products.filter((p) => p.isTrending && p.slug !== "siena-tote").slice(0, 3);

  return (
    <section className="container py-2 md:py-6">
      <SectionHeading title="Shop by Price" />
      <div className="grid grid-cols-3 gap-2">
        {items.map((p, index) => (
          <ProductCard key={p.id} product={p} variant="full" priority={index === 0} />
        ))}
      </div>
    </section>
  );
}
