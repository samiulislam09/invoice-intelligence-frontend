"use client";
import { FileStack, GitCompareArrows, LogOut, ScanText, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { get, send } from "@/lib/api";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Documents", icon: FileStack },
  { href: "/search", label: "Search", icon: Search },
  { href: "/compare", label: "Cross-check", icon: GitCompareArrows },
];

export function Nav() {
  const path = usePathname();
  const outside = path === "/login" || path === "/signup";
  return (
    <header className="sticky top-0 z-40 border-b bg-card">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:gap-8 sm:px-6">
        <Link href="/" aria-label="Document Intelligence" className="flex items-center gap-2.5 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground"><ScanText className="size-4.5" aria-hidden /></span>
          <span className="hidden md:inline">Document Intelligence</span>
        </Link>
        {!outside && <nav aria-label="Main" className="flex gap-1">
          {LINKS.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? path === "/" || path.startsWith("/documents") : path.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn("flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                  active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                <Icon className="hidden size-4 sm:block" aria-hidden />{label}
              </Link>
            );
          })}
        </nav>}
        {!outside && <Account />}
      </div>
    </header>
  );
}

function Account() {
  const { data } = useSWR("/auth/me", get<{ email: string }>, { revalidateOnFocus: false });
  async function logOut() {
    try { await send("POST", "/auth/logout"); } finally { location.assign("/login"); }
  }
  return (
    <div className="ml-auto flex min-w-0 items-center gap-3">
      {data && <span className="hidden truncate text-sm text-muted-foreground lg:inline" title={data.email}>{data.email}</span>}
      <Button variant="ghost" onClick={logOut} aria-label="Log out" className="text-muted-foreground"><LogOut /><span className="hidden sm:inline">Log out</span></Button>
    </div>
  );
}
