import { askAboutRecording } from "@/app/requests/[id]/actions";
import { RecordingProblem } from "@/components/investigation-scope";
import { RecordingQuestion } from "@/components/recording-question";
import { RecordingUpload } from "@/components/recording-upload";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRequestDate } from "@/lib/format-date";
import type { Recording } from "@/lib/recordings";
import { clock } from "@/lib/video";

function RecordingItem({ recording }: { recording: Recording }) {
  const lines = recording.summary.split("\n").filter(Boolean);
  return (
    <li className="flex flex-col gap-4 border-t pt-6 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-1">
        <h3 className="font-medium wrap-anywhere">{recording.name}</h3>
        <p className="text-sm text-muted-foreground">
          {clock(recording.seconds)} · read{" "}
          <time dateTime={recording.createdAt}>
            {formatRequestDate(recording.createdAt)}
          </time>
        </p>
      </div>
      <ol aria-label="Timeline" className="flex flex-col gap-1 leading-7">
        {lines.map((line, i) => (
          <li key={i} className="wrap-anywhere">
            {line}
          </li>
        ))}
      </ol>
      <RecordingQuestion
        ask={askAboutRecording.bind(null, recording.id)}
        inputId={`question-${recording.id}`}
      />
    </li>
  );
}

type RecordingsSectionProps = {
  requestId: string;
  // Newest first.
  recordings: Recording[];
  // The largest file the server takes, in bytes.
  maxBytes: number;
};

export function RecordingsSection({
  requestId,
  recordings,
  maxBytes,
}: RecordingsSectionProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recordings</CardTitle>
        <CardAction>
          <RecordingUpload requestId={requestId} maxBytes={maxBytes} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {/* Announced when it appears, since reading a recording can take minutes. */}
        <div aria-live="polite" className="empty:hidden">
          <RecordingProblem />
        </div>
        {recordings.length === 0 ? (
          <p className="text-muted-foreground">No recordings yet.</p>
        ) : (
          <ul className="flex flex-col gap-6">
            {recordings.map((recording) => (
              <RecordingItem key={recording.id} recording={recording} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RecordingsSectionSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recordings</CardTitle>
        <CardAction>
          <Skeleton className="h-9 w-36 rounded-lg" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <Skeleton className="h-5 w-2/3" />
      </CardContent>
    </Card>
  );
}
