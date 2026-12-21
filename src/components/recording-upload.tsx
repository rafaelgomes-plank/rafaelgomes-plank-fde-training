"use client";

import { FileUpload } from "@/components/file-upload";
import { usePageActions } from "@/components/investigation-scope";
import { TOO_LARGE } from "@/lib/recording-limits";

type RecordingUploadProps = {
  requestId: string;
  // The largest file the server takes, in bytes.
  maxBytes: number;
};

export function RecordingUpload({ requestId, maxBytes }: RecordingUploadProps) {
  const { investigation, upload, asking } = usePageActions();
  return (
    <FileUpload
      action={upload.start}
      name="recording"
      accept="video/*"
      label="Attach recording"
      busyLabel="Reading recording…"
      check={([file]) => (file.size > maxBytes ? TOO_LARGE : undefined)}
      onRefuse={upload.refuse}
      disabled={investigation.pending || asking}
    >
      <input type="hidden" name="id" value={requestId} />
    </FileUpload>
  );
}
