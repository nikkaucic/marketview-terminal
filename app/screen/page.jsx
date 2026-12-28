import SiteHeader from "@/app/components/SiteHeader";

import Screen from "@/app/components/Screen";

export const metadata = {
  title: "Screen — MarketView",
};

export default function ScreenPage() {
  return (
    <>
      <SiteHeader current="/more">
        <span className="meta">every SEC filer with tagged fundamentals · click a ticker for everything about it</span>
      </SiteHeader>
      <main>
        <Screen />
      </main>
    </>
  );
}
