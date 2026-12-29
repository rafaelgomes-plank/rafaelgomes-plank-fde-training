import { serve } from "inngest/next";

import { inngest } from "@/inngest/client";
import { documentApproval } from "@/inngest/document-approval";
import { reminders } from "@/inngest/reminders";
import { syncTicketsRun } from "@/inngest/sync-tickets";
import { watch } from "@/inngest/watch";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [documentApproval, reminders, syncTicketsRun, watch],
});
