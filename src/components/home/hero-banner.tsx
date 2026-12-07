import { getImageProps } from "@/components/ui/image";

export function HeroBanner() {
  const imageProps = {
    alt: "Kibana women's bag collection",
    fill: true,
    loading: "eager",
    fetchPriority: "high",
    quality: 100,
    sizes: "100vw",
    className: "object-cover",
  } as const;
  const { props: desktop } = getImageProps({
    ...imageProps,
    src: "/mv/women-hero-desktop.webp",
  });
  const { props: mobile } = getImageProps({
    ...imageProps,
    src: "/mv/hero1.webp",
  });

  return (
    <section className="relative w-full overflow-hidden bg-kibana-tile">
      <div className="relative aspect-[4/5] w-full sm:aspect-[3/1]">
        <div className="absolute inset-0">
          <picture>
            <source media="(min-width: 640px)" srcSet={desktop.srcSet} sizes={desktop.sizes} />
            <img {...mobile} />
          </picture>
        </div>

        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/45 via-black/10 to-transparent" />
      </div>
    </section>
  );
}
