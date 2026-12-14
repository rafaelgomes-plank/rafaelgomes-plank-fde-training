import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const links = [
  { href: "/chat", label: "Chat" },
  { href: "/requests", label: "Requests" },
  { href: "/policies", label: "Policies" },
  { href: "/admin", label: "Admin" },
] as const;

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-264 items-center justify-between px-6 sm:px-12">
        <Link href="/" className="font-semibold tracking-tight">
          WorkBot
        </Link>
        <nav className="-mr-1 flex items-center min-[375px]:-mr-2 sm:-mr-2.5 sm:gap-1">
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                buttonVariants({ variant: "ghost" }),
                // Tighter on phones, so every link fits beside the name.
                "px-1 min-[375px]:px-2 sm:px-2.5",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
