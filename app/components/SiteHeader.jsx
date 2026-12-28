import Link from "next/link";

// One header for every page: the MarketView wordmark, four destinations in plain
// words, and a slot on the right for what this page is (on Today: the close the
// prices are from and when the book was last rebuilt). The active tab is the
// brand accent on its faint tint. Screen and the studies are under More.
export function Wordmark() {
  return (
    <Link href="/" className="bb-mark" aria-label="MarketView, today">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
        <rect x="0.5" y="0.5" width="17" height="17" rx="5" fill="var(--accent)" />
        <path d="M5 11.5 L7.6 8.6 L9.6 10.4 L13 6.5" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>MarketView</span>
    </Link>
  );
}

// `jump` (Today only): in-page anchors, e.g. [["#lists", "Lists"], ["#news-macro", "News & Macro"]],
// and the header then aligns to Today's wide container.
export default function SiteHeader({ current, children, jump }) {
  const nav = [
    ["/", "Today"], ["/record", "Record"], ["/more", "More"], ["/guide", "Guide"],
  ];
  return (
    <header className={`bb-top${jump ? " wide" : ""}`}>
      <Wordmark />
      <nav className="bb-nav" aria-label="Pages">
        {nav.map(([href, label]) => (
          <Link key={href} href={href}
                className={current === href ? "on" : ""}
                aria-current={current === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {jump?.length > 0 && (
        <nav className="bb-jump" aria-label="On this page">
          {jump.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
        </nav>
      )}
      {children && <div className="bb-top-meta">{children}</div>}
    </header>
  );
}
