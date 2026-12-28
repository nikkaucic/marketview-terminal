import { renderCard } from "@/lib/ogCard";

// The same card as app/opengraph-image.tsx, served as twitter:image; the design and the data reads live in lib/ogCard.tsx.
// The constants are literal here because Next reads them statically from this file.
export const alt =
  "MarketView: what to buy now, what to wait for, what to close. An AI PM desk's calls on a quant-screened core book.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function TwitterImage() {
  return renderCard();
}
