"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { inngest } from "@/inngest/client";
import {
  documentReceived,
  documentReviewed,
  remindersRequested,
} from "@/inngest/events";
import {
  batchProblem,
  type DocumentState,
  START_FAILED,
} from "@/lib/document-limits";
import { discard, getItem, receive } from "@/lib/inbox";

const reviewSchema = z.object({
  id: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
});

// The name only, since a driver's message can hold hosts or SQL.
function errorName(error: unknown) {
  return error instanceof Error ? error.name : "unknown";
}

// Stores the batch, then starts one run per file. If the runs can't be
// started, the batch is removed again, so no upload waits for nothing.
export async function uploadDocuments(
  _: DocumentState,
  formData: FormData,
): Promise<DocumentState> {
  // TODO(auth): require a signed-in admin.
  const files = formData
    .getAll("documents")
    .filter((entry): entry is File => entry instanceof File);
  const problem = batchProblem(files);
  if (problem) return { problem };

  const ids: string[] = [];
  try {
    for (const file of files) {
      const item = await receive({
        data: new Uint8Array(await file.arrayBuffer()),
        name: file.name,
        mediaType: file.type,
      });
      ids.push(item.id);
    }
    await inngest.send(ids.map((id) => documentReceived.create({ id })));
  } catch (error) {
    console.error(`Uploading documents: ${errorName(error)}`);
    await discard(ids).catch((undo: unknown) =>
      console.error(`Undoing the upload: ${errorName(undo)}`),
    );
    return { problem: START_FAILED };
  }
  refresh();
  return {};
}

// Acts only on a document that still waits, so a late click does nothing.
export async function review(id: string, decision: string): Promise<void> {
  // TODO(auth): require a signed-in reviewer.
  const input = reviewSchema.safeParse({ id, decision });
  if (!input.success) return;
  const item = await getItem(input.data.id);
  if (item?.status !== "awaiting_review") return;
  await inngest.send(documentReviewed.create(input.data));
}

export async function runReminders(): Promise<void> {
  // TODO(auth): require a signed-in admin.
  await inngest.send(remindersRequested.create({}));
}
