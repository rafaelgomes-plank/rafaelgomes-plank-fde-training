import { DocumentFields } from "@/components/document-fields";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KIND_LABELS } from "@/lib/document-format";
import type { StoredDocument } from "@/lib/document-model";
import { formatRequestDate } from "@/lib/format-date";

function DocumentItem({ document }: { document: StoredDocument }) {
  return (
    <li className="flex flex-col gap-4 border-t pt-6 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-1">
        <h3 className="font-medium wrap-anywhere">{document.name}</h3>
        <p className="text-sm text-muted-foreground">
          {KIND_LABELS[document.kind]} · read{" "}
          <time dateTime={document.createdAt}>
            {formatRequestDate(document.createdAt)}
          </time>
        </p>
      </div>
      <DocumentFields document={document} />
    </li>
  );
}

// Newest first.
export function DocumentsSection({
  documents,
}: {
  documents: StoredDocument[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Documents</CardTitle>
      </CardHeader>
      <CardContent>
        {documents.length === 0 ? (
          <p className="text-muted-foreground">No documents yet.</p>
        ) : (
          <ul className="flex flex-col gap-6">
            {documents.map((document) => (
              <DocumentItem key={document.id} document={document} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function DocumentsSectionSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Documents</CardTitle>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-5 w-2/3" />
      </CardContent>
    </Card>
  );
}
