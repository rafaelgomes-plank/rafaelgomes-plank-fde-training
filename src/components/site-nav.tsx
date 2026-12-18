"use client";

import { XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

const links = [
  { href: "/chat", label: "Chat" },
  { href: "/voice", label: "Voice" },
  { href: "/dashboards", label: "Dashboards" },
  { href: "/requests", label: "Requests" },
  { href: "/policies", label: "Policies" },
  { href: "/settings", label: "Settings" },
  { href: "/admin", label: "Admin" },
] as const;

type NavLinksProps = {
  linkClassName?: string;
  onSelect?(): void;
};

function Links({
  pathname,
  linkClassName,
  onSelect,
}: NavLinksProps & { pathname: string | null }) {
  return links.map(({ href, label }) => {
    const current = pathname === href || pathname?.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        aria-current={current ? "page" : undefined}
        onClick={onSelect}
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "text-muted-foreground",
          linkClassName,
          current && "font-semibold text-foreground",
        )}
      >
        {label}
      </Link>
    );
  });
}

function CurrentLinks(props: NavLinksProps) {
  return <Links {...props} pathname={usePathname()} />;
}

// The path isn't known while a page such as /requests/[id] is prerendered.
// Only the links wait for it, so the menu button works right away.
function NavLinks({
  className,
  ...props
}: NavLinksProps & { className: string }) {
  return (
    <nav aria-label="Main" className={className}>
      <Suspense fallback={<Links {...props} pathname={null} />}>
        <CurrentLinks {...props} />
      </Suspense>
    </nav>
  );
}

export function SiteNav() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <NavLinks className="-mr-2.5 hidden items-center gap-1 sm:flex" />
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        className="contents sm:hidden"
      >
        <CollapsibleTrigger
          render={
            <Button variant="outline" size="lg" className="px-3.5 sm:hidden" />
          }
        >
          {open ? "Close menu" : "Menu"}
          {open && <XIcon aria-hidden="true" />}
        </CollapsibleTrigger>
        <CollapsibleContent className="basis-full pb-3 sm:hidden">
          <NavLinks
            className="flex flex-col gap-0.5"
            linkClassName="h-10 justify-start px-3 aria-[current=page]:bg-muted"
            onSelect={() => setOpen(false)}
          />
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}
