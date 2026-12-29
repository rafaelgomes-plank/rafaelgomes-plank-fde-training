"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const links = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/assistant", label: "Assistant" },
  { href: "/admin/inbox", label: "Inbox" },
  { href: "/admin/tickets", label: "Tickets" },
  { href: "/admin/traces", label: "Traces" },
  { href: "/admin/prompts", label: "Prompts" },
  { href: "/admin/evals", label: "Evals" },
  { href: "/admin/settings", label: "Settings" },
] as const;

// Overview matches only /admin, since every admin page starts with it; the
// other links also match the pages under them.
function isCurrent(pathname: string, href: string) {
  if (href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin">
      <ul className="flex flex-wrap justify-center gap-1 md:flex-col md:justify-start">
        {links.map(({ href, label }) => {
          const current = isCurrent(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  "w-full justify-start text-muted-foreground",
                  current && "bg-muted font-semibold text-foreground",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
