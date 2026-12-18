import { Badge } from "@/components/ui/badge";
import { fieldLabel, formatValue } from "@/lib/document-format";
import { schemas, type StoredDocument } from "@/lib/document-model";

// The schema's order, since the database doesn't keep a record's key order.
function fieldsOf({ kind, record }: StoredDocument): string[] {
  const known = Object.keys(schemas[kind].shape);
  const extra = Object.keys(record).filter((field) => !known.includes(field));
  return [...known.filter((field) => Object.hasOwn(record, field)), ...extra];
}

function Value({ value }: { value: unknown }) {
  if (!Array.isArray(value) || value.length === 0) {
    return <span className="wrap-anywhere">{formatValue(value)}</span>;
  }
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5">
      {value.map((item, i) => (
        <li key={i} className="wrap-anywhere">
          {formatValue(item)}
        </li>
      ))}
    </ul>
  );
}

export function DocumentFields({ document }: { document: StoredDocument }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[12rem_1fr]">
      {fieldsOf(document).map((field) => (
        <div key={field} className="contents">
          <dt className="flex items-start gap-2 font-medium">
            {fieldLabel(field)}
            {document.review.includes(field) ? (
              <Badge variant="destructive">Check</Badge>
            ) : null}
          </dt>
          <dd className="text-muted-foreground">
            <Value value={document.record[field]} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
