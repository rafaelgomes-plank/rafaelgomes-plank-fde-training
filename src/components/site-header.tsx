import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-264 items-center justify-between px-6 sm:px-12">
        <Link href="/" className="font-semibold tracking-tight">
          WorkBot
        </Link>
        <nav className="-mr-2.5 flex items-center gap-1">
          <Link
            href="/requests"
            className={buttonVariants({ variant: "ghost" })}
          >
            Requests
          </Link>
          <Link
            href="/policies"
            className={buttonVariants({ variant: "ghost" })}
          >
            Policies
          </Link>
          <Link href="/admin" className={buttonVariants({ variant: "ghost" })}>
            Admin
          </Link>
        </nav>
      </div>
    </header>
  );
}
