const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

// `updated` is a YYYY-MM-DD date, shown the same in every time zone.
export function PolicyUpdated({ updated }: { updated: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      Updated{" "}
      <time dateTime={updated}>
        {dateFormat.format(new Date(`${updated}T00:00:00Z`))}
      </time>
    </p>
  );
}
