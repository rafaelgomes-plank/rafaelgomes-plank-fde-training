import Link from "next/link";

import { SiteNav } from "@/components/site-nav";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex min-h-14 w-full max-w-264 flex-wrap items-center justify-between px-6 sm:px-12">
        <Link href="/" className="font-semibold tracking-tight">
          WorkBot
        </Link>
        <SiteNav />
      </div>
    </header>
  );
}
