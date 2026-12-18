// No server code here, so Client Components may import it.

import type { DocumentKind } from "@/lib/document-model";

export const KIND_LABELS = {
  invoice: "Invoice",
  email: "Email",
  letter: "Letter",
  job: "Job posting",
} as const satisfies Record<DocumentKind, string>;

export const NOT_STATED = "Not stated";

// `dueDate` reads "Due date".
export function fieldLabel(field: string): string {
  const words = field.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isNamedValue(
  value: object,
): value is { name: unknown; value: unknown } {
  const keys = Object.keys(value);
  return keys.length === 2 && keys.includes("name") && keys.includes("value");
}

function formatObject(value: object): string {
  if (isNamedValue(value)) {
    return `${formatValue(value.name)}: ${formatValue(value.value)}`;
  }
  return Object.entries(value)
    .filter(([, inner]) => inner !== null && inner !== undefined)
    .map(([key, inner]) => `${fieldLabel(key)}: ${formatValue(inner)}`)
    .join(", ");
}

// One line of text for any value a record holds.
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return NOT_STATED;
  if (Array.isArray(value)) {
    if (value.length === 0) return "None";
    return value.map(formatValue).join("; ");
  }
  if (typeof value === "object") return formatObject(value) || NOT_STATED;
  return String(value);
}

// Cut to `max` UTF-16 units, as schemas count, ending in "…", never splitting a character.
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let kept = "";
  for (const character of text) {
    if (kept.length + character.length > max - 1) break;
    kept += character;
  }
  return `${kept}…`;
}
