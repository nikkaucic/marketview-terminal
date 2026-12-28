import Link from "next/link";

import SiteHeader from "@/app/components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <SiteHeader current={null} />
      <main>
        <section className="wide">
          <h2>Not on the book</h2>
          <div className="unavailable">
            No page by that name. A company page exists for every sealed name,
            every name the analysts refused or looked at, the reference assets
            and the sector ETFs; anything else is on{" "}
            <Link href="/screen">the screen</Link> or not in the store at all.
          </div>
        </section>
      </main>
    </>
  );
}
