// Control characters but tab and newline, and invisible ones that hide or reorder text.
const CONTROL =
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

export function printable(text: string): string {
  return text.replace(CONTROL, "");
}

// For JSON: escapes those characters instead, so no value changes.
export function printableJson(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(
    CONTROL,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
