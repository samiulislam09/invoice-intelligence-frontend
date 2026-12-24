"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [["/", "Documents"], ["/search", "Search"], ["/compare", "Cross-check"]];

export function Nav() {
  const path = usePathname();
  return (
    <header className="top">
      <Link href="/" className="brand">Document Intelligence</Link>
      <nav aria-label="Main">
        {LINKS.map(([href, label]) => {
          const active = href === "/" ? path === "/" || path.startsWith("/documents") : path.startsWith(href);
          return <Link key={href} href={href} aria-current={active ? "page" : undefined}>{label}</Link>;
        })}
      </nav>
    </header>
  );
}
