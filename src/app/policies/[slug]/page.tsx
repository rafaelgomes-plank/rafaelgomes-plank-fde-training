import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { Suspense } from "react";

import {
  PolicyArticle,
  PolicyArticleSkeleton,
} from "@/components/policy-article";
import { buttonVariants } from "@/components/ui/button";
import { getPolicy, listPolicies } from "@/lib/policies";

export function generateStaticParams() {
  return listPolicies().map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/policies/[slug]">): Promise<Metadata> {
  const policy = getPolicy((await params).slug);
  return { title: policy?.title };
}

// Read inside <Suspense>, so every policy link shares one prefetched shell.
async function PolicyContent({
  params,
}: Pick<PageProps<"/policies/[slug]">, "params">) {
  const policy = getPolicy((await params).slug);
  if (!policy) notFound();

  return <PolicyArticle {...policy} />;
}

export default function PolicyPage({ params }: PageProps<"/policies/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-4 px-6 pt-12 pb-14 sm:px-12">
      <Link
        href="/policies"
        className={buttonVariants({
          variant: "ghost",
          className: "-ml-2.5 gap-2 self-start",
        })}
      >
        <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
        All policies
      </Link>
      <Suspense fallback={<PolicyArticleSkeleton />}>
        <PolicyContent params={params} />
      </Suspense>
    </main>
  );
}
