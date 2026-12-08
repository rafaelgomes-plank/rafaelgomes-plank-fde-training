import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";

import { PolicyMarkdown } from "@/components/policy-markdown";
import { PolicyUpdated } from "@/components/policy-updated";
import { buttonVariants } from "@/components/ui/button";
import { getPolicy, listPolicies } from "@/lib/policies";

// Every policy is prerendered at build time; any other slug gets the 404 page.
export function generateStaticParams() {
  return listPolicies().map(({ slug }) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/policies/[slug]">): Promise<Metadata> {
  const policy = getPolicy((await params).slug);
  return { title: policy?.title };
}

export default async function PolicyPage({
  params,
}: PageProps<"/policies/[slug]">) {
  const policy = getPolicy((await params).slug);
  if (!policy) notFound();

  return (
    <main className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-9 px-6 pt-12 pb-14 sm:px-12">
      <div className="flex flex-col gap-4">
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
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            {policy.title}
          </h1>
          <PolicyUpdated updated={policy.updated} />
        </div>
      </div>
      <article className="max-w-prose">
        <PolicyMarkdown>{policy.body}</PolicyMarkdown>
      </article>
    </main>
  );
}
