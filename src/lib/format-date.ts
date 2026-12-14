// Pinned to UTC, so the server and every browser show the same text.
const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatRequestDate(iso: string): string {
  return `${dateFormat.format(new Date(iso))} UTC`;
}
