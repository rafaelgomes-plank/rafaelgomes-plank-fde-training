const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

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
