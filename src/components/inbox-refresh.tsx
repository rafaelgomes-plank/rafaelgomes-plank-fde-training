"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const REFRESH_MS = 5000;

// Re-renders the page on the server, so a status changes without a reload.
export function InboxRefresh({ unfinished }: { unfinished: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!unfinished) return;
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [unfinished, router]);

  return null;
}
