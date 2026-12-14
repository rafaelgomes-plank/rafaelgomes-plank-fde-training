"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { forget, forgetAll } from "@/lib/memory";
import { visitorId } from "@/lib/visitor";

export async function forgetMemory(formData: FormData): Promise<void> {
  const visitor = await visitorId();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!visitor || !id.success) return;

  await forget(visitor, id.data);
  refresh();
}

export async function forgetAllMemories(): Promise<void> {
  const visitor = await visitorId();
  if (!visitor) return;

  await forgetAll(visitor);
  refresh();
}
