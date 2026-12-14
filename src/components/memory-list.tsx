import { forgetMemory } from "@/app/settings/actions";
import { ForgetAllButton } from "@/components/forget-all-button";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { type Memory, MEMORY_KINDS, type MemoryKind } from "@/lib/memory";

const KIND_LABELS: Record<MemoryKind, string> = {
  preference: "Preferences",
  entity: "Teams, systems and people",
  case: "Requests you work on",
};

function MemoryItem({ memory }: { memory: Memory }) {
  return (
    <li className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="min-w-0 wrap-anywhere">{memory.text}</span>
      <form action={forgetMemory}>
        <input type="hidden" name="id" value={memory.id} />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          aria-label={`Forget: ${memory.text}`}
        >
          Forget
        </Button>
      </form>
    </li>
  );
}

export function MemoryList({ memories }: { memories: Memory[] }) {
  if (memories.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No memories yet</EmptyTitle>
          <EmptyDescription>
            What you tell WorkBot about yourself in the chat will show up here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const groups = MEMORY_KINDS.map((kind) => ({
    kind,
    items: memories.filter((memory) => memory.kind === kind),
  })).filter(({ items }) => items.length > 0);

  return (
    <div className="flex flex-col gap-8">
      {groups.map(({ kind, items }) => (
        <section key={kind} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{KIND_LABELS[kind]}</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {items.map((memory) => (
              <MemoryItem key={memory.id} memory={memory} />
            ))}
          </ul>
        </section>
      ))}
      <ForgetAllButton />
    </div>
  );
}

export function MemoryListSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-36 w-full" />
    </div>
  );
}
