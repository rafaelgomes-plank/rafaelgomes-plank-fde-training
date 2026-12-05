import { cacheLife } from "next/cache";

// Cached so pages stay prerendered. The "days" profile refreshes the year
// within a day of it changing, without regenerating pages more often.
async function getCurrentYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

export async function SiteFooter() {
  const year = await getCurrentYear();

  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-1 px-6 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Company work, uncomplicated.</p>
        <p>&copy; {year} WorkBot</p>
      </div>
    </footer>
  );
}
