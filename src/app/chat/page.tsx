import type { Metadata } from "next";
import { Suspense } from "react";

import { Conversations } from "@/components/conversations";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Chat" };

function ConversationsSkeleton() {
  return (
    <div className="border-b p-4 md:w-60 md:border-r md:border-b-0">
      <Skeleton className="h-8 w-full" />
    </div>
  );
}

export default function ChatPage() {
  return (
    <main className="flex min-h-96 flex-1 basis-0 flex-col overflow-hidden md:flex-row">
      <h1 className="sr-only">Chat</h1>
      <Suspense fallback={<ConversationsSkeleton />}>
        <Conversations />
      </Suspense>
    </main>
  );
}
