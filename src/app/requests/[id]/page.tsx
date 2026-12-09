import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Suspense } from "react";

import {
  RequestDetail,
  RequestDetailSkeleton,
} from "@/components/request-detail";
import { track } from "@/lib/analytics";
import { getRequest } from "@/lib/requests";

export async function generateMetadata({
  params,
}: PageProps<"/requests/[id]">): Promise<Metadata> {
  const request = await getRequest((await params).id);
  return { title: request?.title ?? "Request not found" };
}

async function RequestDetailContent({ id }: { id: string }) {
  // Read on every visit so the page always shows the request's current state.
  const request = await getRequest(id);
  if (!request) notFound();
  await track("request_viewed", {
    requestId: request.id,
    team: request.team,
    status: request.status,
  });
  return <RequestDetail request={request} />;
}

export default function RequestDetailPage({
  params,
}: PageProps<"/requests/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <Link
        href="/requests"
        className="inline-flex items-center gap-2 self-start text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        All requests
      </Link>
      <Suspense fallback={<RequestDetailSkeleton />}>
        {params.then(({ id }) => (
          <RequestDetailContent id={id} />
        ))}
      </Suspense>
    </main>
  );
}
