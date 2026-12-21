import { serve } from "inngest/next";

import { inngest } from "@/inngest/client";
import { documentApproval } from "@/inngest/document-approval";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [documentApproval],
});
