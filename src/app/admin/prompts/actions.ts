"use server";

import { refresh } from "next/cache";

import { addVersion, setShares } from "@/lib/prompts";

export type PromptFormState = {
  problem?: string;
  // Typed text kept after a rejected submit, which resets the form.
  text?: string;
  note?: string;
  // Changes on every submit, so the form remounts with fresh values.
  attempt: number;
};

const SHARE_FIELD = /^share-(\d+)$/;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// An empty or non-numeric share becomes NaN, which the split rejects.
function sharesOf(formData: FormData): Record<number, number> {
  const shares: Record<number, number> = {};
  for (const [key, value] of formData) {
    const match = SHARE_FIELD.exec(key);
    if (!match || typeof value !== "string") continue;
    shares[Number(match[1])] = value.trim() ? Number(value) : NaN;
  }
  return shares;
}

export async function saveShares(
  state: PromptFormState,
  formData: FormData,
): Promise<PromptFormState> {
  // TODO(auth): require a signed-in admin.
  const attempt = state.attempt + 1;
  const saved = await setShares(field(formData, "name"), sharesOf(formData));
  if (!saved.ok) return { problem: saved.problem, attempt };
  refresh();
  return { attempt };
}

export async function saveVersion(
  state: PromptFormState,
  formData: FormData,
): Promise<PromptFormState> {
  // TODO(auth): require a signed-in admin.
  const attempt = state.attempt + 1;
  const text = field(formData, "text");
  const note = field(formData, "note");
  const saved = await addVersion(field(formData, "name"), text, note);
  if (!saved.ok) return { problem: saved.problem, text, note, attempt };
  refresh();
  return { attempt };
}
