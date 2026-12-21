import { serve } from "inngest/next";

import { inngest } from "@/inngest/client";
import { documentApproval } from "@/inngest/document-approval";

// A step can make a model call, as in POST /api/documents.
export const maxDuration = 120;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [documentApproval],
});
