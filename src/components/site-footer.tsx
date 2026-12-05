import { cacheLife } from "next/cache";

// Cached so pages stay prerendered. `expire` caps how long the old year can be
// served: after a day, the next request waits for fresh HTML. `revalidate` must
// be shorter than `expire`, so pages refresh in the background every 12 hours.
async function getCurrentYear() {
  "use cache";
  cacheLife({ revalidate: 60 * 60 * 12, expire: 60 * 60 * 24 });
  return new Date().getFullYear();
}

export async function SiteFooter() {
  const year = await getCurrentYear();

  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-1 px-6 py-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>Company work, uncomplicated.</p>
        <p>&copy; {year} WorkBot</p>
      </div>
    </footer>
  );
}
