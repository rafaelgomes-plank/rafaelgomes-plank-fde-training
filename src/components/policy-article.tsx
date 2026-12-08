import { PolicyMarkdown } from "@/components/policy-markdown";
import { PolicyUpdated } from "@/components/policy-updated";
import { Skeleton } from "@/components/ui/skeleton";

type PolicyArticleProps = {
  title: string;
  updated: string;
  body: string;
};

function PolicyArticleShell({
  heading,
  children,
}: {
  heading: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article className="flex max-w-prose flex-col gap-9">
      <div className="flex flex-col gap-2">{heading}</div>
      {children}
    </article>
  );
}

export function PolicyArticle({ title, updated, body }: PolicyArticleProps) {
  return (
    <PolicyArticleShell
      heading={
        <>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <PolicyUpdated updated={updated} />
        </>
      }
    >
      <PolicyMarkdown>{body}</PolicyMarkdown>
    </PolicyArticleShell>
  );
}

export function PolicyArticleSkeleton() {
  return (
    <PolicyArticleShell
      heading={
        <>
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-5 w-40" />
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {Array.from({ length: 2 }, (_, section) => (
          <div key={section} className="flex flex-col gap-3">
            <Skeleton className="mt-4 h-7 w-40" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-11/12" />
            <Skeleton className="h-5 w-3/4" />
          </div>
        ))}
      </div>
    </PolicyArticleShell>
  );
}
